using System;
using System.Collections.Generic;
using Karachi.Core;
using UnityEngine;

namespace Karachi.Gameplay
{
    /// <summary>
    /// Small IMGUI developer console available only in the Editor and Development Builds.
    /// It pauses gameplay while open and exposes safe diagnostic/settings commands.
    /// </summary>
    public sealed class KarachiDevelopmentConsole : MonoBehaviour
    {
        private readonly List<string> _lines = new List<string>();
        private bool _open;
        private bool _resumeOnClose;
        private CursorLockMode _previousLockState;
        private bool _previousCursorVisible;
        private string _command = string.Empty;
        private Vector2 _scroll;

        private const int MaxLines = 80;

        private void Awake()
        {
            // The component is only attached in the Editor or a Development Build.
            // Keep a second runtime guard in case it is added manually to a release scene.
            if (!Application.isEditor && !Debug.isDebugBuild)
            {
                enabled = false;
                Destroy(this);
            }
        }

        private void Update()
        {
            if (KarachiInputService.ConsoleTogglePressedThisFrame)
            {
                if (_open) CloseConsole();
                else OpenConsole();
            }

            if (_open && KarachiInputService.ConsoleSubmitPressedThisFrame)
                ExecuteCommand();
        }

        private void OpenConsole()
        {
            GameMode current = GameStateService.CurrentMode;
            if (current != GameMode.Playing && current != GameMode.Paused)
                return;

            _resumeOnClose = current == GameMode.Playing;
            if (_resumeOnClose) GameStateService.Pause();

            _previousLockState = Cursor.lockState;
            _previousCursorVisible = Cursor.visible;
            Cursor.lockState = CursorLockMode.None;
            Cursor.visible = true;

            _open = true;
            KarachiInputService.SetDeveloperConsoleOpen(true);
            AddLine("Karachi Developer Console — type 'help'.");
        }

        private void CloseConsole()
        {
            _open = false;
            KarachiInputService.SetDeveloperConsoleOpen(false);
            if (_resumeOnClose)
                GameStateService.Resume();

            Cursor.lockState = _previousLockState;
            Cursor.visible = _previousCursorVisible;
        }

        private void OnDisable()
        {
            if (_open) CloseConsole();
        }

        private void OnGUI()
        {
            if (!_open) return;

            float scale = Mathf.Clamp(Mathf.Min(Screen.width / 1440f, Screen.height / 900f), 0.65f, 1f);
            float width = Mathf.Min(760f * scale, Screen.width - 32f);
            float height = Mathf.Min(520f * scale, Screen.height - 32f);
            Rect panel = new Rect(16f, 16f, width, height);

            Color previous = GUI.color;
            GUI.color = new Color(0.025f, 0.035f, 0.045f, 0.97f);
            GUI.Box(panel, GUIContent.none);
            GUI.color = previous;

            GUI.BeginGroup(new Rect(panel.x + 14f * scale, panel.y + 12f * scale,
                panel.width - 28f * scale, panel.height - 24f * scale));

            GUIStyle heading = new GUIStyle(GUI.skin.label)
            {
                fontSize = Mathf.RoundToInt(18f * scale),
                fontStyle = FontStyle.Bold
            };
            heading.normal.textColor = new Color(1f, 0.52f, 0.18f);

            GUIStyle output = new GUIStyle(GUI.skin.label)
            {
                fontSize = Mathf.RoundToInt(12f * scale),
                wordWrap = true,
                alignment = TextAnchor.UpperLeft
            };
            output.normal.textColor = new Color(0.83f, 0.88f, 0.91f);

            GUI.Label(new Rect(0f, 0f, panel.width - 60f * scale, 28f * scale),
                "KARACHI FREE ROAM  /  DEVELOPER CONSOLE", heading);

            if (GUI.Button(new Rect(panel.width - 94f * scale, 0f, 78f * scale, 26f * scale), "CLOSE"))
                CloseConsole();

            string status = BuildStatus();
            GUI.Label(new Rect(0f, 32f * scale, panel.width - 28f * scale, 34f * scale), status, output);

            float inputY = panel.height - 66f * scale;
            GUI.SetNextControlName("KarachiDevConsoleCommand");
            _command = GUI.TextField(
                new Rect(0f, inputY, panel.width - 138f * scale, 34f * scale),
                _command);

            if (GUI.Button(new Rect(panel.width - 128f * scale, inputY, 112f * scale, 34f * scale), "EXECUTE"))
                ExecuteCommand();

            Rect scrollRect = new Rect(0f, 72f * scale, panel.width - 28f * scale, inputY - 82f * scale);
            float contentHeight = Mathf.Max(scrollRect.height, _lines.Count * 20f * scale);
            _scroll = GUI.BeginScrollView(
                scrollRect,
                _scroll,
                new Rect(0f, 0f, scrollRect.width - 20f * scale, contentHeight));

            float lineY = 0f;
            for (int i = 0; i < _lines.Count; i++)
            {
                GUI.Label(new Rect(0f, lineY, scrollRect.width - 24f * scale, 20f * scale), _lines[i], output);
                lineY += 20f * scale;
            }
            GUI.EndScrollView();
            GUI.EndGroup();
            GUI.color = previous;
        }

        private string BuildStatus()
        {
            GameBootstrap bootstrap = GameBootstrap.Instance;
            string quality = QualitySettings.GetQualityLevel() >= 0 &&
                QualitySettings.GetQualityLevel() < QualitySettings.names.Length
                ? QualitySettings.names[QualitySettings.GetQualityLevel()]
                : "Unknown";
            float fps = 1f / Mathf.Max(0.0001f, Time.unscaledDeltaTime);

            if (bootstrap == null || bootstrap.worldStreamer == null)
                return $"Mode: {GameStateService.CurrentMode} | Quality: {quality} | FPS: {fps:0}";

            var streamer = bootstrap.worldStreamer;
            return $"Mode: {GameStateService.CurrentMode} | Quality: {quality} | FPS: {fps:0} | " +
                   $"Sector: {streamer.CurrentSector.x},{streamer.CurrentSector.y} | " +
                   $"Near/Mid/Far/Unloaded: {streamer.NearCount}/{streamer.MidCount}/{streamer.FarCount}/{streamer.UnloadedCount}";
        }

        private void ExecuteCommand()
        {
            string raw = _command.Trim();
            if (string.IsNullOrEmpty(raw)) return;

            AddLine("> " + raw);
            _command = string.Empty;

            string[] parts = raw.Split(new[] { ' ' }, StringSplitOptions.RemoveEmptyEntries);
            string verb = parts[0].ToLowerInvariant();
            string argument = parts.Length > 1 ? parts[1].ToLowerInvariant() : string.Empty;
            GameBootstrap bootstrap = GameBootstrap.Instance;

            switch (verb)
            {
                case "help":
                    AddLine("Commands: help, status, clear, save, quality low|medium|high|ultra, time morning|noon|golden|night, weather clear|haze|rain");
                    break;
                case "status":
                    AddLine(BuildStatus());
                    break;
                case "clear":
                    _lines.Clear();
                    break;
                case "save":
                    if (bootstrap == null) AddLine("GameBootstrap is not available.");
                    else { bootstrap.SaveProgress(); AddLine("Save written."); }
                    break;
                case "quality":
                    if (bootstrap == null || !Enum.TryParse(argument, true, out GraphicsQuality quality))
                    {
                        AddLine("Usage: quality low|medium|high|ultra");
                        break;
                    }
                    bootstrap.SetGraphicsQuality(quality);
                    AddLine("Graphics quality set to " + quality + ".");
                    break;
                case "time":
                    if (bootstrap == null || bootstrap.skyController == null ||
                        !Enum.TryParse(argument, true, out TimePreset timePreset))
                    {
                        AddLine("Time command unavailable. Usage: time morning|noon|golden|night");
                        break;
                    }
                    bootstrap.CurrentSave.timePreset = timePreset;
                    bootstrap.skyController.SetTimePreset(timePreset);
                    bootstrap.SaveProgress();
                    AddLine("Time preset set to " + timePreset + ".");
                    break;
                case "weather":
                    if (bootstrap == null || bootstrap.skyController == null ||
                        !Enum.TryParse(argument, true, out WeatherMode weather))
                    {
                        AddLine("Weather command unavailable. Usage: weather clear|haze|rain");
                        break;
                    }
                    bootstrap.CurrentSave.weather = weather;
                    bootstrap.skyController.SetWeather(weather);
                    bootstrap.SaveProgress();
                    AddLine("Weather set to " + weather + ".");
                    break;
                default:
                    AddLine("Unknown command. Type 'help'.");
                    break;
            }
        }

        private void AddLine(string line)
        {
            _lines.Add(line);
            while (_lines.Count > MaxLines) _lines.RemoveAt(0);
            _scroll.y = Mathf.Max(0f, _lines.Count * 20f - 220f);
        }
    }
}
