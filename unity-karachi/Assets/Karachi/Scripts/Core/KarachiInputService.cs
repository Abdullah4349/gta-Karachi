using System;
using System.Collections.Generic;
using Unity.Scripting.LifecycleManagement;
using UnityEngine;
using UnityEngine.InputSystem;

namespace Karachi.Core
{
    public enum KarachiInputContext { OnFoot, Driving, Boat }

    /// <summary>
    /// Owns the runtime Input Action Asset and its five action maps. Exactly one
    /// movement context is active at a time; Camera and UI remain independent.
    /// Mobile virtual controls continue to enter through VirtualInputState.
    /// </summary>
    [NoAutoStaticsCleanup]
    public static class KarachiInputService
    {
        private const string BindingOverridesKey = "Karachi.Input.BindingOverrides";

        [Serializable]
        private sealed class BindingOverrideCollection
        {
            public List<BindingOverrideEntry> entries = new List<BindingOverrideEntry>();
        }

        [Serializable]
        private sealed class BindingOverrideEntry
        {
            public string mapName;
            public string actionName;
            public int bindingIndex;
            public string overridePath;
        }

        private static InputActionAsset _asset;
        private static InputActionMap _onFoot;
        private static InputActionMap _driving;
        private static InputActionMap _boat;
        private static InputActionMap _ui;
        private static InputActionMap _camera;
        private static KarachiInputContext _context = KarachiInputContext.OnFoot;
        private static InputActionRebindingExtensions.RebindingOperation _rebindOperation;
        private static Vector2 _mobileLookDelta;
        private static int _lastInteractConsumedFrame = -1;

        public static bool IsInitialized => _asset != null;
        public static bool IsDeveloperConsoleOpen { get; private set; }
        public static bool IsRebinding { get; private set; }
        public static string LastRebindMessage { get; private set; } = string.Empty;
        public static KarachiInputContext ActiveContext => _context;

        private static InputActionMap ActiveMovementMap
        {
            get
            {
                switch (_context)
                {
                    case KarachiInputContext.Driving: return _driving;
                    case KarachiInputContext.Boat: return _boat;
                    default: return _onFoot;
                }
            }
        }

        public static Vector2 Move
        {
            get
            {
                InputActionMap map = ActiveMovementMap;
                if (map == null) return Vector2.zero;

                Vector2 value = ReadVector2(map, "MoveStick");
                if (IsPressed(map, "MoveUp")) value.y += 1f;
                if (IsPressed(map, "MoveDown")) value.y -= 1f;
                if (IsPressed(map, "MoveRight")) value.x += 1f;
                if (IsPressed(map, "MoveLeft")) value.x -= 1f;
                return Vector2.ClampMagnitude(value, 1f);
            }
        }

        public static Vector2 MouseLook => IsPressed(_camera, "MouseLookHold")
            ? ReadVector2(_camera, "MouseLook")
            : Vector2.zero;
        public static Vector2 GamepadLook => ReadVector2(_camera, "GamepadLook");

        public static void AddMobileLookDelta(Vector2 delta)
        {
            if (GameStateService.IsGameplayActive)
                _mobileLookDelta += delta;
        }

        public static Vector2 ConsumeMobileLookDelta()
        {
            Vector2 delta = _mobileLookDelta;
            _mobileLookDelta = Vector2.zero;
            return delta;
        }

        public static void ClearMobileLookDelta()
        {
            _mobileLookDelta = Vector2.zero;
        }
        public static Vector2 PointerPosition => ReadVector2(_ui, "PointerPosition");

        public static bool JumpPressedThisFrame => WasPressed(_onFoot, "Jump");
        public static bool SprintHeld => IsPressed(_onFoot, "Sprint");
        public static bool InteractPressedThisFrame => WasPressed(ActiveMovementMap, "Interact");

        public static bool ConsumeInteractPressedThisFrame()
        {
            if (_lastInteractConsumedFrame == Time.frameCount || !InteractPressedThisFrame)
                return false;
            _lastInteractConsumedFrame = Time.frameCount;
            return true;
        }

        public static bool PausePressedThisFrame => !IsDeveloperConsoleOpen && !IsRebinding && WasPressed(_ui, "Pause");
        public static bool CameraCyclePressedThisFrame => WasPressed(_camera, "CameraCycle");
        public static bool ControlsTogglePressedThisFrame => WasPressed(_ui, "ControlsToggle");
        public static bool HandbrakeHeld => IsPressed(ActiveMovementMap, "Handbrake");
        public static bool BoostHeld => IsPressed(ActiveMovementMap, "Boost");
        public static bool HornHeld => IsPressed(ActiveMovementMap, "Horn");
        public static bool FlipRecoverPressedThisFrame => WasPressed(ActiveMovementMap, "FlipRecover");
        public static bool FirePressedThisFrame => WasPressed(_onFoot, "Fire");
        public static bool ReloadPressedThisFrame => WasPressed(_onFoot, "Reload");
        public static bool ConsoleTogglePressedThisFrame => WasPressed(_ui, "ConsoleToggle");
        public static bool ConsoleSubmitPressedThisFrame => WasPressed(_ui, "ConsoleSubmit");

        public static void Initialize()
        {
            if (_asset != null) return;

            _asset = ScriptableObject.CreateInstance<InputActionAsset>();
            _asset.name = "Karachi Runtime Input Actions";

            _onFoot = _asset.AddActionMap("OnFoot");
            AddMovementActions(_onFoot, includeOnFootActions: true, includeVehicleActions: false);

            _driving = _asset.AddActionMap("Driving");
            AddMovementActions(_driving, includeOnFootActions: false, includeVehicleActions: true);

            _boat = _asset.AddActionMap("Boat");
            AddMovementActions(_boat, includeOnFootActions: false, includeVehicleActions: true);

            _camera = _asset.AddActionMap("Camera");
            AddButton(_camera, "CameraCycle", "<Keyboard>/c", "<Gamepad>/dpad/right");
            AddButton(_camera, "MouseLookHold", "<Mouse>/rightButton");
            AddValue(_camera, "MouseLook", "<Mouse>/delta");
            AddValue(_camera, "GamepadLook", "<Gamepad>/rightStick");

            _ui = _asset.AddActionMap("UI");
            AddButton(_ui, "Pause", "<Keyboard>/escape", "<Gamepad>/start");
            AddButton(_ui, "ControlsToggle", "<Keyboard>/f1");
            AddButton(_ui, "ConsoleToggle", "<Keyboard>/f2");
            AddButton(_ui, "ConsoleSubmit", "<Keyboard>/enter");
            AddValue(_ui, "PointerPosition", "<Pointer>/position");

            LoadBindingOverrides();
            GameStateService.StateChanged += HandleGameStateChanged;
            ApplyEnabledMaps(GameStateService.CurrentMode);
        }

        private static void AddMovementActions(
            InputActionMap map, bool includeOnFootActions, bool includeVehicleActions)
        {
            InputAction move = map.AddAction("MoveStick", InputActionType.Value, expectedControlLayout: "Vector2");
            move.AddBinding("<Gamepad>/leftStick");
            move.AddBinding("<Joystick>/stick");

            AddButton(map, "MoveUp", "<Keyboard>/w", "<Keyboard>/upArrow");
            AddButton(map, "MoveDown", "<Keyboard>/s", "<Keyboard>/downArrow");
            AddButton(map, "MoveLeft", "<Keyboard>/a", "<Keyboard>/leftArrow");
            AddButton(map, "MoveRight", "<Keyboard>/d", "<Keyboard>/rightArrow");

            if (includeOnFootActions)
            {
                AddButton(map, "Jump", "<Keyboard>/space", "<Gamepad>/buttonSouth");
                AddButton(map, "Sprint", "<Keyboard>/leftShift", "<Gamepad>/leftStickPress");
                AddButton(map, "Fire", "<Mouse>/leftButton", "<Gamepad>/rightTrigger");
                AddButton(map, "Reload", "<Keyboard>/t", "<Gamepad>/buttonNorth");
            }

            if (includeVehicleActions)
            {
                AddButton(map, "Interact", "<Keyboard>/e", "<Gamepad>/buttonWest");
                AddButton(map, "Handbrake", "<Keyboard>/space", "<Gamepad>/buttonSouth");
                AddButton(map, "Boost", "<Keyboard>/leftShift", "<Gamepad>/rightShoulder");
                AddButton(map, "Horn", "<Keyboard>/h", "<Gamepad>/dpad/down");
                AddButton(map, "FlipRecover", "<Keyboard>/r", "<Gamepad>/buttonEast");
            }
            else
            {
                AddButton(map, "Interact", "<Keyboard>/e", "<Gamepad>/buttonWest");
            }
        }

        private static InputAction AddButton(InputActionMap map, string name, string primary, string secondary = null)
        {
            InputAction action = map.AddAction(name, InputActionType.Button);
            if (!string.IsNullOrEmpty(primary)) action.AddBinding(primary);
            if (!string.IsNullOrEmpty(secondary)) action.AddBinding(secondary);
            return action;
        }

        private static InputAction AddValue(InputActionMap map, string name, string binding)
        {
            InputAction action = map.AddAction(name, InputActionType.Value, expectedControlLayout: "Vector2");
            action.AddBinding(binding);
            return action;
        }

        private static Vector2 ReadVector2(InputActionMap map, string actionName)
        {
            InputAction action = map != null ? map.FindAction(actionName, false) : null;
            return action != null && action.enabled ? action.ReadValue<Vector2>() : Vector2.zero;
        }

        private static bool IsPressed(InputActionMap map, string actionName)
        {
            InputAction action = map != null ? map.FindAction(actionName, false) : null;
            return action != null && action.enabled && action.IsPressed();
        }

        private static bool WasPressed(InputActionMap map, string actionName)
        {
            InputAction action = map != null ? map.FindAction(actionName, false) : null;
            return action != null && action.enabled && action.WasPressedThisFrame();
        }

        public static bool VerifyActionMaps(out string report)
        {
            if (_asset == null) Initialize();

            var errors = new List<string>();
            if (_asset == null || _asset.actionMaps.Count != 5)
                errors.Add("Expected exactly five action maps (OnFoot, Driving, Boat, UI, Camera).");

            VerifyMap(_onFoot, errors, "MoveStick", "MoveUp", "MoveDown", "MoveLeft", "MoveRight", "Jump", "Sprint", "Interact", "Fire", "Reload");
            VerifyMap(_driving, errors, "MoveStick", "MoveUp", "MoveDown", "MoveLeft", "MoveRight", "Interact", "Handbrake", "Boost", "Horn", "FlipRecover");
            VerifyMap(_boat, errors, "MoveStick", "MoveUp", "MoveDown", "MoveLeft", "MoveRight", "Interact", "Handbrake", "Boost", "Horn", "FlipRecover");
            VerifyMap(_ui, errors, "Pause", "ControlsToggle", "ConsoleToggle", "ConsoleSubmit", "PointerPosition");
            VerifyMap(_camera, errors, "CameraCycle", "MouseLookHold", "MouseLook", "GamepadLook");

            report = errors.Count == 0
                ? "Five input maps and their required actions are present."
                : string.Join("\\n", errors);
            return errors.Count == 0;
        }

        private static void VerifyMap(InputActionMap map, List<string> errors, params string[] requiredActions)
        {
            if (map == null)
            {
                errors.Add("Missing required input action map.");
                return;
            }

            foreach (string actionName in requiredActions)
            {
                if (map.FindAction(actionName, false) == null)
                    errors.Add("Map '" + map.name + "' is missing action '" + actionName + "'.");
            }
        }

        public static void SetContext(KarachiInputContext context)
        {
            _context = context;
            if (_asset != null)
                ApplyEnabledMaps(GameStateService.CurrentMode);
        }

        private static void HandleGameStateChanged(GameMode previous, GameMode next)
        {
            ApplyEnabledMaps(next);
        }

        private static bool ShouldEnableMap(InputActionMap map, GameMode mode)
        {
            if (mode == GameMode.Playing)
                return map == ActiveMovementMap || map == _camera || map == _ui;
            return (mode == GameMode.Paused || mode == GameMode.Title) && map == _ui;
        }

        private static void ApplyEnabledMaps(GameMode mode)
        {
            if (_asset == null) return;

            SetMapEnabled(_onFoot, ShouldEnableMap(_onFoot, mode));
            SetMapEnabled(_driving, ShouldEnableMap(_driving, mode));
            SetMapEnabled(_boat, ShouldEnableMap(_boat, mode));
            SetMapEnabled(_camera, ShouldEnableMap(_camera, mode));
            SetMapEnabled(_ui, ShouldEnableMap(_ui, mode));
        }

        private static void SetMapEnabled(InputActionMap map, bool enabled)
        {
            if (map == null) return;
            if (enabled && !map.enabled) map.Enable();
            else if (!enabled && map.enabled) map.Disable();
        }

        private static IEnumerable<InputActionMap> AllMaps()
        {
            if (_onFoot != null) yield return _onFoot;
            if (_driving != null) yield return _driving;
            if (_boat != null) yield return _boat;
            if (_camera != null) yield return _camera;
            if (_ui != null) yield return _ui;
        }

        private static InputAction FindAction(string actionName, int bindingIndex, out InputActionMap owner)
        {
            InputActionMap preferred = ActiveMovementMap;
            InputAction action = preferred != null ? preferred.FindAction(actionName, false) : null;
            if (action != null && bindingIndex >= 0 && bindingIndex < action.bindings.Count)
            {
                owner = preferred;
                return action;
            }

            foreach (InputActionMap map in AllMaps())
            {
                action = map.FindAction(actionName, false);
                if (action != null && bindingIndex >= 0 && bindingIndex < action.bindings.Count)
                {
                    owner = map;
                    return action;
                }
            }

            owner = null;
            return null;
        }

        private static void LoadBindingOverrides()
        {
            string json = PlayerPrefs.GetString(BindingOverridesKey, string.Empty);
            if (string.IsNullOrEmpty(json)) return;

            try
            {
                BindingOverrideCollection saved = JsonUtility.FromJson<BindingOverrideCollection>(json);
                if (saved?.entries == null) return;

                foreach (BindingOverrideEntry entry in saved.entries)
                {
                    if (entry == null || string.IsNullOrEmpty(entry.actionName) ||
                        string.IsNullOrEmpty(entry.overridePath)) continue;

                    if (!string.IsNullOrEmpty(entry.mapName))
                    {
                        InputActionMap map = _asset.FindActionMap(entry.mapName, false);
                        InputAction action = map != null ? map.FindAction(entry.actionName, false) : null;
                        if (action != null && entry.bindingIndex >= 0 && entry.bindingIndex < action.bindings.Count)
                            action.ApplyBindingOverride(entry.bindingIndex, entry.overridePath);
                    }
                    else
                    {
                        // Backward compatibility with the original single Gameplay map.
                        foreach (InputActionMap map in AllMaps())
                        {
                            InputAction action = map.FindAction(entry.actionName, false);
                            if (action != null && entry.bindingIndex >= 0 && entry.bindingIndex < action.bindings.Count)
                                action.ApplyBindingOverride(entry.bindingIndex, entry.overridePath);
                        }
                    }
                }
            }
            catch (Exception exception)
            {
                Debug.LogWarning("[KarachiInputService] Saved control bindings could not be loaded: " + exception.Message);
                PlayerPrefs.DeleteKey(BindingOverridesKey);
            }
        }

        public static string GetBindingDisplayString(string actionName, int bindingIndex = 0)
        {
            InputAction action = FindAction(actionName, bindingIndex, out _);
            return action == null ? "Unbound" : action.GetBindingDisplayString(bindingIndex);
        }

        public static bool BeginRebinding(string actionName, int bindingIndex = 0)
        {
            if (_asset == null) Initialize();
            if (IsRebinding || _asset == null) return false;

            InputAction action = FindAction(actionName, bindingIndex, out _);
            if (action == null) return false;

            action.Disable();
            IsRebinding = true;
            LastRebindMessage = "Waiting for input. Press Escape to cancel.";

            _rebindOperation = action.PerformInteractiveRebinding(bindingIndex)
                .WithCancelingThrough("<Keyboard>/escape")
                .OnComplete(operation =>
                {
                    string overridePath = action.bindings[bindingIndex].overridePath;
                    operation.Dispose();
                    _rebindOperation = null;
                    ApplyOverrideToMatchingActions(action.name, bindingIndex, overridePath);
                    IsRebinding = false;
                    if (ShouldEnableMap(action.actionMap, GameStateService.CurrentMode))
                        action.Enable();
                    LastRebindMessage = action.name + " set to " + action.GetBindingDisplayString(bindingIndex) + ".";
                    SaveBindingOverrides();
                    ApplyEnabledMaps(GameStateService.CurrentMode);
                })
                .OnCancel(operation =>
                {
                    operation.Dispose();
                    _rebindOperation = null;
                    IsRebinding = false;
                    LastRebindMessage = action.name + " rebind cancelled.";
                    if (ShouldEnableMap(action.actionMap, GameStateService.CurrentMode))
                        action.Enable();
                    ApplyEnabledMaps(GameStateService.CurrentMode);
                });

            _rebindOperation.Start();
            return true;
        }

        private static void ApplyOverrideToMatchingActions(string actionName, int bindingIndex, string overridePath)
        {
            if (string.IsNullOrEmpty(overridePath)) return;
            foreach (InputActionMap map in AllMaps())
            {
                InputAction action = map.FindAction(actionName, false);
                if (action != null && bindingIndex >= 0 && bindingIndex < action.bindings.Count)
                    action.ApplyBindingOverride(bindingIndex, overridePath);
            }
        }

        public static void ResetBinding(string actionName, int bindingIndex = 0)
        {
            if (_asset == null) return;
            bool found = false;
            foreach (InputActionMap map in AllMaps())
            {
                InputAction action = map.FindAction(actionName, false);
                if (action == null || bindingIndex < 0 || bindingIndex >= action.bindings.Count) continue;
                action.RemoveBindingOverride(bindingIndex);
                found = true;
            }

            if (!found) return;
            SaveBindingOverrides();
            LastRebindMessage = actionName + " restored to default.";
        }

        public static void SetDeveloperConsoleOpen(bool isOpen)
        {
            IsDeveloperConsoleOpen = isOpen;
        }

        public static void SaveBindingOverrides()
        {
            if (_asset == null) return;

            var saved = new BindingOverrideCollection();
            foreach (InputActionMap map in AllMaps())
            {
                foreach (InputAction action in map.actions)
                {
                    for (int i = 0; i < action.bindings.Count; i++)
                    {
                        string path = action.bindings[i].overridePath;
                        if (string.IsNullOrEmpty(path)) continue;
                        saved.entries.Add(new BindingOverrideEntry
                        {
                            mapName = map.name,
                            actionName = action.name,
                            bindingIndex = i,
                            overridePath = path
                        });
                    }
                }
            }

            PlayerPrefs.SetString(BindingOverridesKey, JsonUtility.ToJson(saved));
            PlayerPrefs.Save();
        }

        public static void Shutdown()
        {
            SaveBindingOverrides();
            GameStateService.StateChanged -= HandleGameStateChanged;

            if (_rebindOperation != null)
            {
                _rebindOperation.Dispose();
                _rebindOperation = null;
            }

            IsRebinding = false;
            IsDeveloperConsoleOpen = false;
            _mobileLookDelta = Vector2.zero;
            _lastInteractConsumedFrame = -1;
            if (_asset != null)
            {
                foreach (InputActionMap map in AllMaps()) map.Disable();

                // The input asset is created dynamically by Initialize(), not loaded from disk.
                // DestroyImmediate is required when an Editor validation tool shuts it down
                // outside Play Mode; normal runtime shutdown keeps Unity's deferred Destroy.
                if (Application.isPlaying)
                    UnityEngine.Object.Destroy(_asset);
                else
                    UnityEngine.Object.DestroyImmediate(_asset);
            }

            _asset = null;
            _onFoot = null;
            _driving = null;
            _boat = null;
            _ui = null;
            _camera = null;
            _context = KarachiInputContext.OnFoot;
        }
    }
}