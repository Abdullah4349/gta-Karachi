using Karachi.Core;
using UnityEngine;

namespace Karachi.Gameplay
{
    /// <summary>
    /// Third-person follow camera, captured mouse-look, and the in-game pause/settings/credits menu.
    /// The menu is drawn with IMGUI so it does not require additional scene Canvas or EventSystem objects.
    /// </summary>
    public sealed class KarachiCameraRig : MonoBehaviour
    {
        private enum PausePage { Main, Settings, Controls, Credits }

        [Header("Target")]
        public Transform target;
        public CameraPreset preset = CameraPreset.Chase;

        [Header("Camera Input")]
        [Range(0.2f, 3f)] public float mouseSensitivity = 1.0f;
        public bool invertY;

        [Header("Follow Smoothing")]
        [Min(0.01f)] public float positionSmoothTime = 0.08f;
        [Min(0.01f)] public float yawSmoothTime = 0.14f;
        [Min(0.1f)] public float rotationSmoothSpeed = 12f;
        [Min(1f)] public float maxFollowSpeed = 120f;

        [Header("Advanced Camera")]
        public Vector3 shoulderOffset = new Vector3(0.48f, 0f, 0f);
        [Min(0f)] public float recenterDelay = 2.4f;
        [Min(0.1f)] public float recenterSpeed = 3.2f;
        private float _lastLookTime;

        [Header("Controls Help")]
        public bool showControlsOnStart = true;
        public KeyCode controlsToggleKey = KeyCode.F1;
        public KeyCode cameraCycleKey = KeyCode.C;
        public KeyCode pauseKey = KeyCode.Escape;

        private float _yaw;
        private float _pitch = 16f;
        private float _yawVelocity;
        private Vector3 _positionVelocity;
        private Transform _lastTarget;
        private bool _showControls;
        private bool IsPaused => GameStateService.CurrentMode == GameMode.Paused;
        private PausePage _pausePage;
        private float _masterVolume = 1f;
        private bool _fullscreen;
        private Vector2 _controlsScroll;
        private Vector2 _settingsScroll;

        private const string SensitivityPref = "Karachi.CameraSensitivity";
        private const string InvertYPref = "Karachi.InvertMouseY";
        private const string VolumePref = "Karachi.MasterVolume";
        private const string FullscreenPref = "Karachi.Fullscreen";

        private void Awake()
        {
            _showControls = showControlsOnStart;
            mouseSensitivity = PlayerPrefs.GetFloat(SensitivityPref, mouseSensitivity);
            invertY = PlayerPrefs.GetInt(InvertYPref, invertY ? 1 : 0) != 0;
            _masterVolume = PlayerPrefs.GetFloat(VolumePref, AudioListener.volume);
            _fullscreen = PlayerPrefs.GetInt(FullscreenPref, Screen.fullScreen ? 1 : 0) != 0;
            AudioListener.volume = Mathf.Clamp01(_masterVolume);
        }

        private void Start()
        {
            if (PlayerPrefs.HasKey(FullscreenPref))
                Screen.fullScreen = _fullscreen;

            GameBootstrap bootstrap = GameBootstrap.Instance;
            if (bootstrap != null && bootstrap.CurrentSave != null)
            {
                _masterVolume = bootstrap.CurrentSave.masterVolume;
                AudioListener.volume = bootstrap.CurrentSave.muted ? 0f : _masterVolume;
            }

            LockGameplayCursor();
        }

        public void CyclePreset()
        {
            preset = (CameraPreset)(((int)preset + 1) % 4);
        }

        public void SetTarget(Transform newTarget)
        {
            target = newTarget;
            _lastTarget = null;
            _positionVelocity = Vector3.zero;
            _yawVelocity = 0f;

            if (target != null)
            {
                _yaw = target.eulerAngles.y;
            }
        }

        private void LateUpdate()
        {
            if (!KarachiInputService.IsRebinding && KarachiInputService.PausePressedThisFrame)
            {
                if (!IsPaused)
                {
                    PauseGame();
                }
                else if (_pausePage != PausePage.Main)
                {
                    SaveMenuSettings();
                    _pausePage = PausePage.Main;
                }
                else
                {
                    ResumeGame();
                }
            }

            if (IsPaused) return;

            if (KarachiInputService.ControlsTogglePressedThisFrame)
            {
                _showControls = !_showControls;
            }

            if (KarachiInputService.CameraCyclePressedThisFrame)
            {
                CyclePreset();
            }

            if (target == null)
            {
                _lastTarget = null;
                return;
            }

            // Reset the follow state when switching between the player and a vehicle.
            if (_lastTarget != target)
            {
                _lastTarget = target;
                _positionVelocity = Vector3.zero;
                _yawVelocity = 0f;
                _yaw = target.eulerAngles.y;
            }

            float dt = Time.deltaTime;
            if (dt <= 0f) return;

            // The cursor is captured during play, so mouse movement continuously controls the camera.
            // When the application temporarily loses focus, smoothly return to the target heading.
            if (Cursor.lockState == CursorLockMode.Locked)
            {
                Vector2 mouseDelta = KarachiInputService.MouseLook;
                _yaw += mouseDelta.x * 0.32f * mouseSensitivity;
                float dy = mouseDelta.y * 0.32f * mouseSensitivity * (invertY ? 1f : -1f);
                _pitch = Mathf.Clamp(_pitch + dy, -5f, 55f);
                if (mouseDelta.sqrMagnitude > 0.001f) _lastLookTime = Time.time;
            }
            else
            {
                _yaw = Mathf.SmoothDampAngle(
                    _yaw,
                    target.eulerAngles.y,
                    ref _yawVelocity,
                    Mathf.Max(0.02f, yawSmoothTime),
                    Mathf.Infinity,
                    dt);
            }

            Vector2 stickLook = KarachiInputService.GamepadLook;
            if (stickLook.sqrMagnitude > 0.0001f)
            {
                _yaw += stickLook.x * 120f * mouseSensitivity * dt;
                float stickPitch = stickLook.y * 120f * mouseSensitivity * dt * (invertY ? 1f : -1f);
                _pitch = Mathf.Clamp(_pitch + stickPitch, -5f, 55f);
                _lastLookTime = Time.time;
            }

            Vector2 touchLook = KarachiInputService.ConsumeMobileLookDelta();
            if (touchLook.sqrMagnitude > 0.0001f)
            {
                _yaw += touchLook.x * 0.16f * mouseSensitivity;
                float touchPitch = touchLook.y * 0.16f * mouseSensitivity * (invertY ? 1f : -1f);
                _pitch = Mathf.Clamp(_pitch + touchPitch, -5f, 55f);
                _lastLookTime = Time.time;
            }

            if (Time.time - _lastLookTime > recenterDelay)
                _yaw = Mathf.LerpAngle(_yaw, target.eulerAngles.y, 1f - Mathf.Exp(-recenterSpeed * dt));

            (float dist, float height, float lookUp) = preset switch
            {
                CameraPreset.Wide => (10.5f, 4.2f, 1.4f),
                CameraPreset.Close => (4.4f, 2.0f, 1.1f),
                CameraPreset.Hood => (0.1f, 1.25f, 1.1f),
                _ => (7.0f, 2.8f, 1.2f)
            };

            Quaternion orbitRotation = Quaternion.Euler(_pitch, _yaw, 0f);
            Vector3 pivot = target.position + Vector3.up * lookUp;
            Vector3 desiredPosition = preset == CameraPreset.Hood
                ? target.position + target.forward * 0.65f + Vector3.up * height
                : pivot - (orbitRotation * Vector3.forward * dist) + Vector3.up * (height * 0.3f)
                    + orbitRotation * shoulderOffset;

            transform.position = Vector3.SmoothDamp(
                transform.position,
                desiredPosition,
                ref _positionVelocity,
                Mathf.Max(0.02f, positionSmoothTime),
                maxFollowSpeed,
                dt);

            Vector3 lookPoint = pivot + (preset == CameraPreset.Hood ? target.forward * 25f : Vector3.zero);
            Vector3 desiredLookDirection = lookPoint - desiredPosition;

            if (desiredLookDirection.sqrMagnitude > 0.0001f)
            {
                Quaternion desiredRotation = Quaternion.LookRotation(desiredLookDirection, Vector3.up);
                float rotationBlend = 1f - Mathf.Exp(-rotationSmoothSpeed * dt);
                transform.rotation = Quaternion.Slerp(transform.rotation, desiredRotation, rotationBlend);
            }
        }

        private void PauseGame()
        {
            if (!GameStateService.Pause()) return;
            _pausePage = PausePage.Main;
            UnlockMenuCursor();
        }

        private void ResumeGame()
        {
            if (!GameStateService.Resume()) return;
            LockGameplayCursor();
        }

        private void LockGameplayCursor()
        {
            Cursor.lockState = CursorLockMode.Locked;
            Cursor.visible = false;
        }

        private void UnlockMenuCursor()
        {
            Cursor.lockState = CursorLockMode.None;
            Cursor.visible = true;
        }

        private void OnApplicationFocus(bool hasFocus)
        {
            if (hasFocus && !IsPaused)
            {
                LockGameplayCursor();
            }
        }

        private void OnDisable()
        {
            if (IsPaused)
            {
                GameStateService.Resume();
            }

            UnlockMenuCursor();
        }

        private void SaveMenuSettings()
        {
            PlayerPrefs.SetFloat(SensitivityPref, mouseSensitivity);
            PlayerPrefs.SetInt(InvertYPref, invertY ? 1 : 0);
            PlayerPrefs.SetFloat(VolumePref, _masterVolume);
            PlayerPrefs.SetInt(FullscreenPref, _fullscreen ? 1 : 0);
            PlayerPrefs.Save();

            GameBootstrap bootstrap = GameBootstrap.Instance;
            if (bootstrap != null)
                bootstrap.SetMasterVolume(_masterVolume);
        }

        private void OnGUI()
        {
if (KarachiInputService.IsDeveloperConsoleOpen) return;
            if (IsPaused)
            {
                DrawPauseMenu();
                return;
            }

            if (!GameStateService.IsGameplayActive)
                return;

            if (_showControls)
            {
                DrawControlsPanel();
            }
        }

        private void DrawPauseMenu()
        {
            float scale = Mathf.Clamp(Mathf.Min(Screen.width / 1280f, Screen.height / 720f), 0.55f, 1f);
            float panelWidth = 620f * scale;
            float panelHeight = 580f * scale;
            Rect panel = new Rect(
                (Screen.width - panelWidth) * 0.5f,
                (Screen.height - panelHeight) * 0.5f,
                panelWidth,
                panelHeight);

            Color previous = GUI.color;
            GUI.color = new Color(0f, 0f, 0f, 0.72f);
            GUI.DrawTexture(new Rect(0f, 0f, Screen.width, Screen.height), Texture2D.whiteTexture);
            GUI.color = new Color(0.055f, 0.065f, 0.08f, 0.98f);
            GUI.Box(panel, GUIContent.none);
            GUI.color = previous;

            GUI.BeginGroup(new Rect(panel.x + 34f * scale, panel.y + 26f * scale,
                panel.width - 68f * scale, panel.height - 52f * scale));

            GUIStyle title = new GUIStyle(GUI.skin.label)
            {
                fontSize = Mathf.RoundToInt(30f * scale),
                fontStyle = FontStyle.Bold,
                alignment = TextAnchor.MiddleCenter
            };
            title.normal.textColor = new Color(1f, 0.48f, 0.14f);

            GUIStyle subtitle = new GUIStyle(GUI.skin.label)
            {
                fontSize = Mathf.RoundToInt(12f * scale),
                alignment = TextAnchor.MiddleCenter
            };
            subtitle.normal.textColor = new Color(0.72f, 0.76f, 0.82f);

            GUIStyle label = new GUIStyle(GUI.skin.label)
            {
                fontSize = Mathf.RoundToInt(15f * scale),
                alignment = TextAnchor.MiddleLeft,
                wordWrap = true
            };
            label.normal.textColor = Color.white;

            GUIStyle button = new GUIStyle(GUI.skin.button)
            {
                fontSize = Mathf.RoundToInt(16f * scale),
                fontStyle = FontStyle.Bold,
                alignment = TextAnchor.MiddleCenter,
                fixedHeight = 48f * scale
            };
            button.normal.textColor = Color.white;
            button.hover.textColor = new Color(1f, 0.72f, 0.42f);

            float contentWidth = panel.width - 68f * scale;
            GUI.Label(new Rect(0f, 0f, contentWidth, 42f * scale), "KARACHI FREE ROAM", title);

            if (_pausePage == PausePage.Main)
            {
                GUI.Label(new Rect(0f, 43f * scale, contentWidth, 24f * scale), "GAME PAUSED", subtitle);

                float y = 104f * scale;
                if (GUI.Button(new Rect(65f * scale, y, contentWidth - 130f * scale, 48f * scale), "RESUME GAME", button))
                    ResumeGame();
                y += 62f * scale;
                if (GUI.Button(new Rect(65f * scale, y, contentWidth - 130f * scale, 48f * scale), "SETTINGS", button))
                    _pausePage = PausePage.Settings;
                y += 62f * scale;
                if (GUI.Button(new Rect(65f * scale, y, contentWidth - 130f * scale, 48f * scale), "CONTROLS / REBIND", button))
                    _pausePage = PausePage.Controls;
                y += 62f * scale;
                if (GUI.Button(new Rect(65f * scale, y, contentWidth - 130f * scale, 48f * scale), "CREDITS", button))
                    _pausePage = PausePage.Credits;
                y += 62f * scale;
                if (GUI.Button(new Rect(65f * scale, y, contentWidth - 130f * scale, 48f * scale), "QUIT TO DESKTOP", button))
                    QuitGame();

                GUI.Label(new Rect(0f, panelHeight - 112f * scale, contentWidth, 24f * scale),
                    "Press " + KarachiInputService.GetBindingDisplayString("Pause") + " to resume. The game is paused.", subtitle);
            }
            else if (_pausePage == PausePage.Settings)
            {
                GUI.Label(new Rect(0f, 48f * scale, contentWidth, 26f * scale), "SETTINGS", subtitle);

                GameBootstrap bootstrap = GameBootstrap.Instance;
                SaveData save = bootstrap != null ? bootstrap.CurrentSave : null;
                float scrollWidth = contentWidth - 24f * scale;
                Rect scrollRect = new Rect(12f * scale, 80f * scale, scrollWidth, 382f * scale);
                Rect contentRect = new Rect(0f, 0f, scrollWidth - 20f * scale, 650f * scale);
                _settingsScroll = GUI.BeginScrollView(scrollRect, _settingsScroll, contentRect);

                float left = 12f * scale;
                float right = contentRect.width - 12f * scale;
                float y = 0f;

                GUI.Label(new Rect(left, y, right - left, 24f * scale),
                    "Mouse sensitivity: " + mouseSensitivity.ToString("0.00"), label);
                y += 28f * scale;
                mouseSensitivity = GUI.HorizontalSlider(
                    new Rect(left, y, right - left, 22f * scale),
                    mouseSensitivity, 0.4f, 2.2f);
                y += 38f * scale;

                if (GUI.Button(new Rect(left, y, right - left, 40f * scale),
                    "Invert vertical mouse: " + (invertY ? "ON" : "OFF"), button))
                    invertY = !invertY;
                y += 48f * scale;

                GUI.Label(new Rect(left, y, right - left, 24f * scale),
                    "Master volume: " + Mathf.RoundToInt(_masterVolume * 100f) + "%", label);
                y += 28f * scale;
                float previousVolume = _masterVolume;
                _masterVolume = GUI.HorizontalSlider(
                    new Rect(left, y, right - left, 22f * scale),
                    _masterVolume, 0f, 1f);
                if (Mathf.Abs(previousVolume - _masterVolume) > 0.002f && bootstrap != null)
                    bootstrap.SetMasterVolume(_masterVolume);
                y += 38f * scale;

                if (save != null && GUI.Button(new Rect(left, y, right - left, 40f * scale),
                    "Mute audio: " + (save.muted ? "ON" : "OFF"), button))
                    bootstrap.SetMuted(!save.muted);
                y += 48f * scale;

                GraphicsQuality activeQuality = save != null ? save.graphicsQuality : GraphicsQuality.Medium;
                if (GUI.Button(new Rect(left, y, right - left, 40f * scale),
                    "Graphics quality: " + activeQuality.ToString().ToUpperInvariant() + "  /  CHANGE", button))
                {
                    if (bootstrap != null)
                        bootstrap.SetGraphicsQuality((GraphicsQuality)(((int)activeQuality + 1) % 4));
                }
                y += 48f * scale;

                TimePreset activeTime = save != null ? save.timePreset : TimePreset.Golden;
                if (GUI.Button(new Rect(left, y, right - left, 40f * scale),
                    "Time of day: " + activeTime.ToString().ToUpperInvariant() + "  /  CHANGE", button))
                {
                    if (bootstrap != null)
                        bootstrap.SetTimePreset((TimePreset)(((int)activeTime + 1) % 4));
                }
                y += 48f * scale;

                WeatherMode activeWeather = save != null ? save.weather : WeatherMode.Clear;
                if (GUI.Button(new Rect(left, y, right - left, 40f * scale),
                    "Weather: " + activeWeather.ToString().ToUpperInvariant() + "  /  CHANGE", button))
                {
                    if (bootstrap != null)
                        bootstrap.SetWeather((WeatherMode)(((int)activeWeather + 1) % 3));
                }
                y += 48f * scale;

                RadioStationId activeRadio = save != null ? save.radioStation : RadioStationId.Off;
                if (GUI.Button(new Rect(left, y, right - left, 40f * scale),
                    "Radio: " + activeRadio.ToString().ToUpperInvariant() + "  /  CHANGE", button))
                {
                    if (bootstrap != null)
                        bootstrap.SetRadioStation((RadioStationId)(((int)activeRadio + 1) % 5));
                }
                y += 48f * scale;

                if (save != null && GUI.Button(new Rect(left, y, right - left, 40f * scale),
                    "Automatic time cycle: " + (save.autoCycle ? "ON" : "OFF"), button))
                    bootstrap.SetAutoCycle(!save.autoCycle);
                y += 48f * scale;

                if (GUI.Button(new Rect(left, y, right - left, 40f * scale),
                    _fullscreen ? "Display mode: FULLSCREEN" : "Display mode: WINDOWED", button))
                {
                    _fullscreen = !_fullscreen;
                    Screen.fullScreen = _fullscreen;
                }

                GUI.EndScrollView();

                if (GUI.Button(new Rect(65f * scale, 474f * scale, contentWidth - 130f * scale, 42f * scale),
                    "SAVE SETTINGS  /  BACK", button))
                {
                    SaveMenuSettings();
                    _pausePage = PausePage.Main;
                }
            }
            else if (_pausePage == PausePage.Controls)
            {
                GUI.Label(new Rect(0f, 48f * scale, contentWidth, 26f * scale), "CONTROLS / REBIND", subtitle);

                float scrollWidth = contentWidth - 36f * scale;
                Rect scrollRect = new Rect(18f * scale, 82f * scale, scrollWidth, 296f * scale);
                Rect contentRect = new Rect(0f, 0f, scrollWidth - 22f * scale, 520f * scale);
                _controlsScroll = GUI.BeginScrollView(scrollRect, _controlsScroll, contentRect);

                float rowY = 0f;
                DrawRebindRow("Move forward", "MoveUp", 0, label, button, scale, contentRect.width, ref rowY);
                DrawRebindRow("Move backward", "MoveDown", 0, label, button, scale, contentRect.width, ref rowY);
                DrawRebindRow("Move left", "MoveLeft", 0, label, button, scale, contentRect.width, ref rowY);
                DrawRebindRow("Move right", "MoveRight", 0, label, button, scale, contentRect.width, ref rowY);
                DrawRebindRow("Jump", "Jump", 0, label, button, scale, contentRect.width, ref rowY);
                DrawRebindRow("Sprint", "Sprint", 0, label, button, scale, contentRect.width, ref rowY);
                DrawRebindRow("Enter / exit vehicle", "Interact", 0, label, button, scale, contentRect.width, ref rowY);
                DrawRebindRow("Pause", "Pause", 0, label, button, scale, contentRect.width, ref rowY);
                DrawRebindRow("Change camera", "CameraCycle", 0, label, button, scale, contentRect.width, ref rowY);
                DrawRebindRow("Handbrake", "Handbrake", 0, label, button, scale, contentRect.width, ref rowY);
                DrawRebindRow("Boost", "Boost", 0, label, button, scale, contentRect.width, ref rowY);
                DrawRebindRow("Horn", "Horn", 0, label, button, scale, contentRect.width, ref rowY);
                DrawRebindRow("Recover vehicle", "FlipRecover", 0, label, button, scale, contentRect.width, ref rowY);
                DrawRebindRow("Fire", "Fire", 0, label, button, scale, contentRect.width, ref rowY);
                DrawRebindRow("Reload", "Reload", 0, label, button, scale, contentRect.width, ref rowY);
                DrawRebindRow("Toggle controls guide", "ControlsToggle", 0, label, button, scale, contentRect.width, ref rowY);

                GUI.EndScrollView();

                string rebindStatus = KarachiInputService.IsRebinding
                    ? "Waiting for input. Press Escape to cancel."
                    : KarachiInputService.LastRebindMessage;
                GUI.Label(new Rect(18f * scale, 384f * scale, contentWidth - 36f * scale, 24f * scale), rebindStatus, subtitle);

                if (GUI.Button(new Rect(65f * scale, 414f * scale, contentWidth - 130f * scale, 38f * scale), "BACK", button))
                {
                    _controlsScroll = Vector2.zero;
                    _pausePage = PausePage.Main;
                }
            }
            else
            {
                GUI.Label(new Rect(0f, 48f * scale, contentWidth, 26f * scale), "CREDITS", subtitle);

                float y = 112f * scale;
                GUI.Label(new Rect(24f * scale, y, contentWidth - 48f * scale, 42f * scale),
                    "Karachi Free Roam", label);
                y += 44f * scale;
                GUI.Label(new Rect(24f * scale, y, contentWidth - 48f * scale, 56f * scale),
                    "An independent open-world city project built with Unity.", label);
                y += 62f * scale;
                GUI.Label(new Rect(24f * scale, y, contentWidth - 48f * scale, 64f * scale),
                    "Map data © OpenStreetMap contributors. OpenStreetMap data is available under the Open Database License (ODbL).", label);
                y += 84f * scale;

                if (GUI.Button(new Rect(65f * scale, y, contentWidth - 130f * scale, 46f * scale),
                    "BACK", button))
                    _pausePage = PausePage.Main;
            }

            GUI.EndGroup();
            GUI.color = previous;
        }

        private static void DrawRebindRow(
            string labelText,
            string actionName,
            int bindingIndex,
            GUIStyle labelStyle,
            GUIStyle buttonStyle,
            float scale,
            float contentWidth,
            ref float y)
        {
            float labelWidth = contentWidth * 0.42f;
            float rowHeight = 28f * scale;
            GUI.Label(new Rect(0f, y, labelWidth - 6f * scale, rowHeight), labelText, labelStyle);

            bool previousEnabled = GUI.enabled;
            GUI.enabled = previousEnabled && !KarachiInputService.IsRebinding;
            string display = KarachiInputService.GetBindingDisplayString(actionName, bindingIndex);
            float resetWidth = 52f * scale;
            float rebindWidth = contentWidth - labelWidth - resetWidth - 4f * scale;
            if (GUI.Button(
                new Rect(labelWidth, y, rebindWidth, rowHeight),
                display + "  /  REBIND",
                buttonStyle))
            {
                KarachiInputService.BeginRebinding(actionName, bindingIndex);
            }
            if (GUI.Button(
                new Rect(labelWidth + rebindWidth + 4f * scale, y, resetWidth, rowHeight),
                "RESET",
                buttonStyle))
            {
                KarachiInputService.ResetBinding(actionName, bindingIndex);
            }
            GUI.enabled = previousEnabled;
            y += 32f * scale;
        }

        private void QuitGame()
        {
            SaveMenuSettings();
            GameStateService.ReturnToTitle();
            Cursor.lockState = CursorLockMode.None;
            Cursor.visible = true;
            Application.Quit();
        }

        private void DrawControlsPanel()
        {
            const float panelWidth = 326f;
            const float panelHeight = 385f;
            float scale = Mathf.Clamp(Screen.width / 1500f, 0.78f, 1f);
            Rect panel = new Rect(16f, 16f, panelWidth * scale, panelHeight * scale);

            Color previousColor = GUI.color;
            GUI.color = new Color(0.035f, 0.045f, 0.06f, 0.93f);
            GUI.Box(panel, GUIContent.none);
            GUI.color = previousColor;

            GUI.BeginGroup(new Rect(panel.x + 14f * scale, panel.y + 10f * scale,
                panel.width - 28f * scale, panel.height - 20f * scale));

            GUIStyle heading = new GUIStyle(GUI.skin.label)
            {
                fontSize = Mathf.RoundToInt(16f * scale),
                fontStyle = FontStyle.Bold,
                normal = { textColor = new Color(1f, 0.48f, 0.12f) }
            };
            GUIStyle section = new GUIStyle(GUI.skin.label)
            {
                fontSize = Mathf.RoundToInt(11f * scale),
                fontStyle = FontStyle.Bold,
                normal = { textColor = new Color(1f, 0.72f, 0.40f) }
            };
            GUIStyle line = new GUIStyle(GUI.skin.label)
            {
                fontSize = Mathf.RoundToInt(11f * scale),
                normal = { textColor = Color.white }
            };

            float y = 0f;
            float lineHeight = 17f * scale;
            GUI.Label(new Rect(0f, y, 280f * scale, 22f * scale), "KARACHI STREETS  |  CONTROLS", heading);
            y += 25f * scale;

            GUI.Label(new Rect(0f, y, 280f * scale, 18f * scale), "ON FOOT", section);
            y += lineHeight;
            string moveBindings =
                KarachiInputService.GetBindingDisplayString("MoveUp") + " / " +
                KarachiInputService.GetBindingDisplayString("MoveDown") + " / " +
                KarachiInputService.GetBindingDisplayString("MoveLeft") + " / " +
                KarachiInputService.GetBindingDisplayString("MoveRight");
            DrawControlLine(line, scale, ref y, moveBindings, "Move");
            DrawControlLine(line, scale, ref y, KarachiInputService.GetBindingDisplayString("Sprint"), "Sprint");
            DrawControlLine(line, scale, ref y, KarachiInputService.GetBindingDisplayString("Jump"), "Jump");
            DrawControlLine(line, scale, ref y, KarachiInputService.GetBindingDisplayString("Interact"), "Enter / exit nearby vehicle");

            y += 4f * scale;
            GUI.Label(new Rect(0f, y, 280f * scale, 18f * scale), "DRIVING", section);
            y += lineHeight;
            DrawControlLine(line, scale, ref y, KarachiInputService.GetBindingDisplayString("MoveUp"), "Accelerate");
            DrawControlLine(line, scale, ref y, KarachiInputService.GetBindingDisplayString("MoveDown"), "Brake / reverse");
            DrawControlLine(line, scale, ref y,
                KarachiInputService.GetBindingDisplayString("MoveLeft") + " / " +
                KarachiInputService.GetBindingDisplayString("MoveRight"), "Steer left / right");
            DrawControlLine(line, scale, ref y, KarachiInputService.GetBindingDisplayString("Handbrake"), "Handbrake");
            DrawControlLine(line, scale, ref y, KarachiInputService.GetBindingDisplayString("Boost"), "Boost");
            DrawControlLine(line, scale, ref y, KarachiInputService.GetBindingDisplayString("Horn"), "Horn");
            DrawControlLine(line, scale, ref y, KarachiInputService.GetBindingDisplayString("FlipRecover"), "Recover flipped vehicle");

            y += 4f * scale;
            GUI.Label(new Rect(0f, y, 280f * scale, 18f * scale), "CAMERA & MENU", section);
            y += lineHeight;
            DrawControlLine(line, scale, ref y, "Hold RMB + move", "Look around");
            DrawControlLine(line, scale, ref y, "Touch-drag", "Look around on mobile");
            DrawControlLine(line, scale, ref y, KarachiInputService.GetBindingDisplayString("CameraCycle"), "Cycle camera view (" + preset + ")");
            DrawControlLine(line, scale, ref y, KarachiInputService.GetBindingDisplayString("Pause"), "Pause / resume and release cursor");
            DrawControlLine(line, scale, ref y, KarachiInputService.GetBindingDisplayString("ControlsToggle"), "Show / hide this guide");

            GUI.EndGroup();
        }

        private static void DrawControlLine(GUIStyle style, float scale, ref float y, string key, string action)
        {
            const float rowHeight = 17f;
            GUI.Label(new Rect(0f, y, 142f * scale, rowHeight * scale), key, style);
            GUI.Label(new Rect(145f * scale, y, 160f * scale, rowHeight * scale), action, style);
            y += rowHeight * scale;
        }
    }
}
