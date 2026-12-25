using System;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.Net.WebSockets;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using Karachi.Core;
using UnityEngine;

namespace Karachi.Networking
{
    public enum MpConnectionStatus { Offline, Connecting, Connected, Reconnecting }

    [Serializable]
    public class RemotePlayerState
    {
        public string id;
        public string name;
        public string accent;
        public float x;
        public float y;
        public float z;
        public float heading;
        public float speed;
        public bool inVehicle;
        public string vehicleType;
        public string vehicleColor;
        public string district;
        public string pose;
        public int wantedStars;

        /// <summary>Converts incoming server Three.js coordinates (+Z South) to Unity (+Z North).</summary>
        public Vector3 UnityPosition => GeoProjection.FromThreeLocal(x, z, y);
        public float UnityHeadingRad => GeoProjection.HeadingFromThree(heading);
    }

    [Serializable]
    public class MpChatMessage
    {
        public string id;
        public string playerId;
        public string name;
        public string accent;
        public string text;
        public long ts;
    }

    /// <summary>
    /// Native .NET ClientWebSocket client matching server.ts /ws JSON protocol:
    /// join, move (~12.5Hz moving / ~1Hz idle), chat, horn, with automatic reconnect backoff.
    /// Converts coordinates at the boundary between Three.js (+Z South) and Unity (+Z North).
    /// </summary>
    public sealed class KarachiMultiplayerClient : MonoBehaviour
    {
        public string serverWsUrl = "ws://localhost:3000/ws";
        public string roomCode = "KARACHI";
        public string playerName = "";

        public MpConnectionStatus Status { get; private set; } = MpConnectionStatus.Offline;
        public string SelfId { get; private set; }
        public Dictionary<string, RemotePlayerState> Players { get; } = new Dictionary<string, RemotePlayerState>();
        public List<MpChatMessage> ChatHistory { get; } = new List<MpChatMessage>();

        public event Action<MpConnectionStatus> OnStatusChanged;
        public event Action<RemotePlayerState> OnPlayerUpdated;
        public event Action<string> OnPlayerLeft;
        public event Action<MpChatMessage> OnChatMessage;
        public event Action<string, Vector3, string> OnRemoteHorn;

        private ClientWebSocket _ws;
        private CancellationTokenSource _cts;
        private readonly ConcurrentQueue<string> _incoming = new ConcurrentQueue<string>();
        private float _lastSendTime;
        private string _lastSig = "";
        private bool _manualClose = true;

        private void Awake()
        {
            if (string.IsNullOrEmpty(playerName))
            {
                playerName = $"Driver-{UnityEngine.Random.Range(1000, 9999)}";
            }
        }

        public async void Connect(string nameOverride = null, string roomOverride = null)
        {
            if (!string.IsNullOrEmpty(nameOverride)) playerName = nameOverride.Trim();
            if (!string.IsNullOrEmpty(roomOverride)) roomCode = roomOverride.Trim().ToUpperInvariant();
            _manualClose = false;
            await ConnectInternalAsync();
        }

        public async void Disconnect()
        {
            _manualClose = true;
            _cts?.Cancel();
            if (_ws != null)
            {
                try
                {
                    if (_ws.State == WebSocketState.Open)
                        await _ws.CloseAsync(WebSocketCloseStatus.NormalClosure, "bye", CancellationToken.None);
                }
                catch { /* ignore close errors */ }
                _ws.Dispose();
                _ws = null;
            }
            Status = MpConnectionStatus.Offline;
            Players.Clear();
            ChatHistory.Clear();
            OnStatusChanged?.Invoke(Status);
        }

        private async Task ConnectInternalAsync()
        {
            _cts?.Cancel();
            _cts = new CancellationTokenSource();
            Status = Status == MpConnectionStatus.Offline ? MpConnectionStatus.Connecting : MpConnectionStatus.Reconnecting;
            OnStatusChanged?.Invoke(Status);

            try
            {
                _ws = new ClientWebSocket();
                await _ws.ConnectAsync(new Uri(serverWsUrl), _cts.Token);
                Status = MpConnectionStatus.Connected;
                OnStatusChanged?.Invoke(Status);

                string joinJson = $"{{\"type\":\"join\",\"name\":\"{Escape(playerName)}\",\"room\":\"{Escape(roomCode)}\"}}";
                await SendRawAsync(joinJson);
                _ = ReceiveLoopAsync(_ws, _cts.Token);
            }
            catch (Exception ex)
            {
                Debug.LogWarning($"[KarachiMP] Connection failed: {ex.Message}");
                if (!_manualClose)
                {
                    Status = MpConnectionStatus.Reconnecting;
                    OnStatusChanged?.Invoke(Status);
                }
            }
        }

        private async Task ReceiveLoopAsync(ClientWebSocket socket, CancellationToken ct)
        {
            var buf = new byte[8192];
            while (!ct.IsCancellationRequested && socket.State == WebSocketState.Open)
            {
                try
                {
                    var sb = new StringBuilder();
                    WebSocketReceiveResult res;
                    do
                    {
                        res = await socket.ReceiveAsync(new ArraySegment<byte>(buf), ct);
                        if (res.MessageType == WebSocketMessageType.Close) return;
                        sb.Append(Encoding.UTF8.GetString(buf, 0, res.Count));
                    } while (!res.EndOfMessage);

                    _incoming.Enqueue(sb.ToString());
                }
                catch
                {
                    return;
                }
            }
        }

        public void SendMove(Vector3 unityPos, float unityHeadingRad, float speed, bool inVehicle, string vehicleType, string vehicleColor, string district, string pose, int wantedStars)
        {
            if (_ws == null || _ws.State != WebSocketState.Open) return;
            // Convert Unity (+Z North) back to server Three.js (+Z South)
            float tx = unityPos.x;
            float ty = unityPos.y;
            float tz = -unityPos.z;
            float tHeading = GeoProjection.HeadingFromThree(unityHeadingRad);

            string sig = $"{tx:F1},{ty:F1},{tz:F1},{tHeading:F2},{inVehicle},{vehicleType},{pose}";
            float minInterval = sig == _lastSig ? 1.1f : 0.08f; // ~12.5Hz moving, ~1Hz idle
            if (Time.unscaledTime - _lastSendTime < minInterval) return;

            _lastSendTime = Time.unscaledTime;
            _lastSig = sig;
            string json = $"{{\"type\":\"move\",\"x\":{tx:F2},\"y\":{ty:F2},\"z\":{tz:F2},\"heading\":{tHeading:F3},\"speed\":{speed:F2},\"inVehicle\":{(inVehicle ? "true" : "false")},\"vehicleType\":\"{Escape(vehicleType)}\",\"vehicleColor\":\"{Escape(vehicleColor)}\",\"district\":\"{Escape(district)}\",\"pose\":\"{Escape(pose)}\",\"wantedStars\":{wantedStars}}}";
            _ = SendRawAsync(json);
        }

        public void SendChat(string text)
        {
            if (string.IsNullOrWhiteSpace(text) || _ws == null || _ws.State != WebSocketState.Open) return;
            string clean = text.Trim();
            if (clean.Length > 180) clean = clean.Substring(0, 180);
            _ = SendRawAsync($"{{\"type\":\"chat\",\"text\":\"{Escape(clean)}\"}}");
        }

        public void SendHorn()
        {
            if (_ws == null || _ws.State != WebSocketState.Open) return;
            _ = SendRawAsync("{\"type\":\"horn\"}");
        }

        private async Task SendRawAsync(string json)
        {
            if (_ws == null || _ws.State != WebSocketState.Open) return;
            var bytes = Encoding.UTF8.GetBytes(json);
            try
            {
                await _ws.SendAsync(new ArraySegment<byte>(bytes), WebSocketMessageType.Text, true, CancellationToken.None);
            }
            catch { /* socket closed mid-send */ }
        }

        private void Update()
        {
            while (_incoming.TryDequeue(out string raw))
            {
                DispatchEnvelope(raw);
            }
        }

        private void DispatchEnvelope(string raw)
        {
            var env = JsonUtility.FromJson<WsEnvelope>(raw);
            if (env == null || string.IsNullOrEmpty(env.type)) return;

            switch (env.type)
            {
                case "init":
                    SelfId = env.id;
                    if (!string.IsNullOrEmpty(env.room)) roomCode = env.room;
                    Players.Clear();
                    if (env.players != null)
                    {
                        foreach (var p in env.players) if (p != null && !string.IsNullOrEmpty(p.id)) Players[p.id] = p;
                    }
                    ChatHistory.Clear();
                    if (env.chat != null) ChatHistory.AddRange(env.chat);
                    break;

                case "player:joined":
                case "player:updated":
                    if (env.player != null && !string.IsNullOrEmpty(env.player.id))
                    {
                        Players[env.player.id] = env.player;
                        OnPlayerUpdated?.Invoke(env.player);
                    }
                    break;

                case "player:left":
                    if (!string.IsNullOrEmpty(env.id) && Players.Remove(env.id)) OnPlayerLeft?.Invoke(env.id);
                    break;

                case "chat:message":
                    if (env.message != null)
                    {
                        ChatHistory.Add(env.message);
                        if (ChatHistory.Count > 30) ChatHistory.RemoveAt(0);
                        OnChatMessage?.Invoke(env.message);
                    }
                    break;

                case "player:horn":
                    OnRemoteHorn?.Invoke(env.id, GeoProjection.FromThreeLocal(env.x, env.z), env.vehicleType);
                    break;
            }
        }

        private static string Escape(string s) => (s ?? string.Empty).Replace("\\", "\\\\").Replace("\"", "\\\"");

        private void OnDestroy() => Disconnect();

        [Serializable]
        private class WsEnvelope
        {
            public string type;
            public string id;
            public string room;
            public float x;
            public float z;
            public string vehicleType;
            public RemotePlayerState player;
            public RemotePlayerState[] players;
            public MpChatMessage message;
            public MpChatMessage[] chat;
        }
    }
}
