using System;
using Unity.Scripting.LifecycleManagement;
using UnityEngine;

namespace Karachi.Core
{
    /// <summary>
    /// Single source of truth for the active game session state and global time scale.
    /// Scene systems observe this service instead of independently pausing the game.
    /// </summary>
    [NoAutoStaticsCleanup]
    public static class GameStateService
    {
        private static GameMode _currentMode = GameMode.Booting;

        public static GameMode CurrentMode => _currentMode;
        public static bool IsGameplayActive => _currentMode == GameMode.Playing;

        public static event Action<GameMode, GameMode> StateChanged;

        [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.SubsystemRegistration)]
        private static void ResetForNewSession()
        {
            _currentMode = GameMode.Booting;
            StateChanged = null;
            Time.timeScale = 1f;
        }

        public static void SetMode(GameMode nextMode)
        {
            Time.timeScale = nextMode == GameMode.Paused ? 0f : 1f;
            if (_currentMode == nextMode) return;

            GameMode previous = _currentMode;
            _currentMode = nextMode;
            StateChanged?.Invoke(previous, nextMode);
        }

        public static void BeginLoading() => SetMode(GameMode.Loading);

        public static void BeginPlay() => SetMode(GameMode.Playing);

        public static bool Pause()
        {
            if (_currentMode != GameMode.Playing) return false;
            SetMode(GameMode.Paused);
            return true;
        }

        public static bool Resume()
        {
            if (_currentMode != GameMode.Paused) return false;
            SetMode(GameMode.Playing);
            return true;
        }

        public static void ReturnToTitle() => SetMode(GameMode.Title);
    }
}
