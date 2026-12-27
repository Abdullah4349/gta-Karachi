using System;
using System.Collections.Generic;
using Unity.Scripting.LifecycleManagement;
using UnityEngine;
using UnityEngine.InputSystem;

namespace Karachi.Core
{
    /// <summary>
    /// Shared keyboard, mouse and gamepad actions for gameplay.
    /// Mobile UI continues to feed VirtualInputState through MobileTouchControls.
    /// The map is created in code and binding overrides persist by action name and
    /// binding index, so regenerated runtime action IDs do not break user remaps.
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
            public string actionName;
            public int bindingIndex;
            public string overridePath;
        }

        private static InputActionAsset _asset;
        private static InputActionMap _gameplay;
        private static InputAction _moveStick;
        private static InputAction _moveUp;
        private static InputAction _moveDown;
        private static InputAction _moveLeft;
        private static InputAction _moveRight;
        private static InputAction _mouseLook;
        private static InputAction _gamepadLook;
        private static InputAction _pointerPosition;
        private static InputAction _jump;
        private static InputAction _sprint;
        private static InputAction _interact;
        private static InputAction _pause;
        private static InputAction _cameraCycle;
        private static InputAction _controlsToggle;
        private static InputAction _handbrake;
        private static InputAction _boost;
        private static InputAction _horn;
        private static InputAction _flipRecover;
        private static InputAction _fire;
        private static InputAction _reload;
        private static InputAction _consoleToggle;
        private static InputAction _consoleSubmit;
        private static InputActionRebindingExtensions.RebindingOperation _rebindOperation;

        public static bool IsInitialized => _asset != null;
        public static bool IsDeveloperConsoleOpen { get; private set; }
        public static bool IsRebinding { get; private set; }
        public static string LastRebindMessage { get; private set; } = string.Empty;

        public static Vector2 Move
        {
            get
            {
                if (_gameplay == null) return Vector2.zero;
                Vector2 value = _moveStick.ReadValue<Vector2>();
                if (_moveUp.IsPressed()) value.y += 1f;
                if (_moveDown.IsPressed()) value.y -= 1f;
                if (_moveRight.IsPressed()) value.x += 1f;
                if (_moveLeft.IsPressed()) value.x -= 1f;
                return Vector2.ClampMagnitude(value, 1f);
            }
        }

        public static Vector2 MouseLook => _mouseLook != null ? _mouseLook.ReadValue<Vector2>() : Vector2.zero;
        public static Vector2 GamepadLook => _gamepadLook != null ? _gamepadLook.ReadValue<Vector2>() : Vector2.zero;
        public static Vector2 PointerPosition => _pointerPosition != null ? _pointerPosition.ReadValue<Vector2>() : Vector2.zero;

        public static bool JumpPressedThisFrame => _jump != null && _jump.WasPressedThisFrame();
        public static bool SprintHeld => _sprint != null && _sprint.IsPressed();
        public static bool InteractPressedThisFrame => _interact != null && _interact.WasPressedThisFrame();
        public static bool PausePressedThisFrame => !IsDeveloperConsoleOpen && _pause != null && _pause.WasPressedThisFrame();
        public static bool CameraCyclePressedThisFrame => _cameraCycle != null && _cameraCycle.WasPressedThisFrame();
        public static bool ControlsTogglePressedThisFrame => _controlsToggle != null && _controlsToggle.WasPressedThisFrame();
        public static bool HandbrakeHeld => _handbrake != null && _handbrake.IsPressed();
        public static bool BoostHeld => _boost != null && _boost.IsPressed();
        public static bool HornHeld => _horn != null && _horn.IsPressed();
        public static bool FlipRecoverPressedThisFrame => _flipRecover != null && _flipRecover.WasPressedThisFrame();
        public static bool FirePressedThisFrame => _fire != null && _fire.WasPressedThisFrame();
        public static bool ReloadPressedThisFrame => _reload != null && _reload.WasPressedThisFrame();
        public static bool ConsoleTogglePressedThisFrame => _consoleToggle != null && _consoleToggle.WasPressedThisFrame();
        public static bool ConsoleSubmitPressedThisFrame => _consoleSubmit != null && _consoleSubmit.WasPressedThisFrame();

        public static void Initialize()
        {
            if (_asset != null) return;

            _asset = ScriptableObject.CreateInstance<InputActionAsset>();
            _asset.name = "Karachi Runtime Input Actions";
            _gameplay = _asset.AddActionMap("Gameplay");

            _moveStick = _gameplay.AddAction("MoveStick", InputActionType.Value, expectedControlLayout: "Vector2");
            _moveStick.AddBinding("<Gamepad>/leftStick");

            _moveUp = AddButton("MoveUp", "<Keyboard>/w", "<Keyboard>/upArrow");
            _moveDown = AddButton("MoveDown", "<Keyboard>/s", "<Keyboard>/downArrow");
            _moveLeft = AddButton("MoveLeft", "<Keyboard>/a", "<Keyboard>/leftArrow");
            _moveRight = AddButton("MoveRight", "<Keyboard>/d", "<Keyboard>/rightArrow");

            _mouseLook = _gameplay.AddAction("MouseLook", InputActionType.Value, expectedControlLayout: "Vector2");
            _mouseLook.AddBinding("<Mouse>/delta");
            _gamepadLook = _gameplay.AddAction("GamepadLook", InputActionType.Value, expectedControlLayout: "Vector2");
            _gamepadLook.AddBinding("<Gamepad>/rightStick");
            _pointerPosition = _gameplay.AddAction("PointerPosition", InputActionType.Value, expectedControlLayout: "Vector2");
            _pointerPosition.AddBinding("<Pointer>/position");

            _jump = AddButton("Jump", "<Keyboard>/space", "<Gamepad>/buttonSouth");
            _sprint = AddButton("Sprint", "<Keyboard>/leftShift", "<Gamepad>/leftStickPress");
            _interact = AddButton("Interact", "<Keyboard>/e", "<Gamepad>/buttonWest");
            _pause = AddButton("Pause", "<Keyboard>/escape", "<Gamepad>/start");
            _cameraCycle = AddButton("CameraCycle", "<Keyboard>/c", "<Gamepad>/dpad/right");
            _controlsToggle = AddButton("ControlsToggle", "<Keyboard>/f1");
            _handbrake = AddButton("Handbrake", "<Keyboard>/space", "<Gamepad>/buttonSouth");
            _boost = AddButton("Boost", "<Keyboard>/leftShift", "<Gamepad>/rightShoulder");
            _horn = AddButton("Horn", "<Keyboard>/h", "<Gamepad>/dpad/down");
            _flipRecover = AddButton("FlipRecover", "<Keyboard>/r", "<Gamepad>/buttonEast");
            _fire = AddButton("Fire", "<Mouse>/leftButton", "<Gamepad>/rightTrigger");
            _reload = AddButton("Reload", "<Keyboard>/t", "<Gamepad>/buttonNorth");
            _consoleToggle = AddButton("ConsoleToggle", "<Keyboard>/f2");
            _consoleSubmit = AddButton("ConsoleSubmit", "<Keyboard>/enter");

            LoadBindingOverrides();
            _gameplay.Enable();
        }

        private static InputAction AddButton(string actionName, string primaryBinding, string secondaryBinding = null)
        {
            InputAction action = _gameplay.AddAction(actionName, InputActionType.Button);
            if (!string.IsNullOrEmpty(primaryBinding)) action.AddBinding(primaryBinding);
            if (!string.IsNullOrEmpty(secondaryBinding)) action.AddBinding(secondaryBinding);
            return action;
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
                    if (entry == null || string.IsNullOrEmpty(entry.actionName) || string.IsNullOrEmpty(entry.overridePath))
                        continue;

                    InputAction action = _gameplay.FindAction(entry.actionName, false);
                    if (action == null || entry.bindingIndex < 0 || entry.bindingIndex >= action.bindings.Count)
                        continue;

                    action.ApplyBindingOverride(entry.bindingIndex, entry.overridePath);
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
            if (_gameplay == null) return "Unavailable";
            InputAction action = _gameplay.FindAction(actionName, false);
            if (action == null || bindingIndex < 0 || bindingIndex >= action.bindings.Count) return "Unbound";
            return action.GetBindingDisplayString(bindingIndex);
        }

        public static bool BeginRebinding(string actionName, int bindingIndex = 0)
        {
            if (_gameplay == null) Initialize();
            if (IsRebinding || _gameplay == null) return false;

            InputAction action = _gameplay.FindAction(actionName, false);
            if (action == null || bindingIndex < 0 || bindingIndex >= action.bindings.Count)
                return false;

            action.Disable();
            IsRebinding = true;
            LastRebindMessage = "Waiting for input. Press Escape to cancel.";

            _rebindOperation = action.PerformInteractiveRebinding(bindingIndex)
                .WithCancelingThrough("<Keyboard>/escape")
                .OnComplete(operation =>
                {
                    operation.Dispose();
                    _rebindOperation = null;
                    action.Enable();
                    IsRebinding = false;
                    LastRebindMessage = action.name + " set to " + action.GetBindingDisplayString(bindingIndex) + ".";
                    SaveBindingOverrides();
                })
                .OnCancel(operation =>
                {
                    operation.Dispose();
                    _rebindOperation = null;
                    action.Enable();
                    IsRebinding = false;
                    LastRebindMessage = action.name + " rebind cancelled.";
                });

            _rebindOperation.Start();
            return true;
        }

        public static void ResetBinding(string actionName, int bindingIndex = 0)
        {
            if (_gameplay == null) return;
            InputAction action = _gameplay.FindAction(actionName, false);
            if (action == null || bindingIndex < 0 || bindingIndex >= action.bindings.Count) return;
            action.RemoveBindingOverride(bindingIndex);
            SaveBindingOverrides();
            LastRebindMessage = action.name + " restored to default.";
        }

        public static void SetDeveloperConsoleOpen(bool isOpen)
        {
            IsDeveloperConsoleOpen = isOpen;
        }

        public static void SaveBindingOverrides()
        {
            if (_gameplay == null) return;

            var saved = new BindingOverrideCollection();
            foreach (InputAction action in _gameplay.actions)
            {
                for (int i = 0; i < action.bindings.Count; i++)
                {
                    string path = action.bindings[i].overridePath;
                    if (string.IsNullOrEmpty(path)) continue;

                    saved.entries.Add(new BindingOverrideEntry
                    {
                        actionName = action.name,
                        bindingIndex = i,
                        overridePath = path
                    });
                }
            }

            PlayerPrefs.SetString(BindingOverridesKey, JsonUtility.ToJson(saved));
            PlayerPrefs.Save();
        }

        public static void Shutdown()
        {
            SaveBindingOverrides();

            if (_rebindOperation != null)
            {
                _rebindOperation.Dispose();
                _rebindOperation = null;
            }

            IsRebinding = false;
            IsDeveloperConsoleOpen = false;
            if (_gameplay != null) _gameplay.Disable();
            if (_asset != null) UnityEngine.Object.Destroy(_asset);

            _asset = null;
            _gameplay = null;
            _moveStick = null;
            _moveUp = null;
            _moveDown = null;
            _moveLeft = null;
            _moveRight = null;
            _mouseLook = null;
            _gamepadLook = null;
            _pointerPosition = null;
            _jump = null;
            _sprint = null;
            _interact = null;
            _pause = null;
            _cameraCycle = null;
            _controlsToggle = null;
            _handbrake = null;
            _boost = null;
            _horn = null;
            _flipRecover = null;
            _fire = null;
            _reload = null;
            _consoleToggle = null;
            _consoleSubmit = null;
        }
    }
}
