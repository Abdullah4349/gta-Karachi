using Karachi.UI;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.EventSystems;
using UnityEngine.InputSystem.UI;
using UnityEngine.UI;

namespace Karachi.Editor
{
    /// <summary>
    /// Generates the free-roam HUD and mobile pause affordance. Pause/settings/controls
    /// themselves are owned by KarachiCameraRig to avoid two competing menu systems.
    /// </summary>
    public static class KarachiPauseMenuSetup
    {
        private const string MainScenePath = "Assets/Scenes/Karachi_Main.unity";

        [MenuItem("Tools/Karachi/Stage 4/Generate HUD and Mobile Pause Button")]
        public static void Generate()
        {
            if (!EditorSceneManager.SaveCurrentModifiedScenesIfUserWantsTo())
                return;
            EditorSceneManager.OpenScene(MainScenePath, OpenSceneMode.Single);

            Canvas canvas = null;
            Canvas[] existingCanvases = Object.FindObjectsByType<Canvas>(FindObjectsSortMode.None);
            for (int i = 0; i < existingCanvases.Length; i++)
            {
                Canvas candidate = existingCanvases[i];
                if (candidate == null || candidate.name == "KarachiMobileControlsCanvas")
                    continue;
                canvas = candidate;
                break;
            }

            if (canvas == null)
            {
                GameObject canvasObject = new GameObject("KarachiRuntimeCanvas",
                    typeof(RectTransform), typeof(Canvas), typeof(CanvasScaler), typeof(GraphicRaycaster));
                Undo.RegisterCreatedObjectUndo(canvasObject, "Create Karachi Runtime Canvas");
                canvas = canvasObject.GetComponent<Canvas>();
                canvas.renderMode = RenderMode.ScreenSpaceOverlay;
                CanvasScaler scaler = canvasObject.GetComponent<CanvasScaler>();
                scaler.uiScaleMode = CanvasScaler.ScaleMode.ScaleWithScreenSize;
                scaler.referenceResolution = new Vector2(1920f, 1080f);
                scaler.matchWidthOrHeight = 0.5f;
            }

            if (canvas.GetComponent<GraphicRaycaster>() == null)
                Undo.AddComponent<GraphicRaycaster>(canvas.gameObject);
            if (canvas.GetComponent<CanvasScaler>() == null)
            {
                CanvasScaler scaler = Undo.AddComponent<CanvasScaler>(canvas.gameObject);
                scaler.uiScaleMode = CanvasScaler.ScaleMode.ScaleWithScreenSize;
                scaler.referenceResolution = new Vector2(1920f, 1080f);
                scaler.matchWidthOrHeight = 0.5f;
            }

            EnsureInputSystemEventSystem();

            RemoveChild(canvas.transform, "KarachiPauseMenuRoot");
            RemoveChild(canvas.transform, "KarachiHUDRoot");
            RemoveChild(canvas.transform, "KarachiPauseButton");

            Canvas mobileCanvas = GameObject.Find("KarachiMobileControlsCanvas") != null
                ? GameObject.Find("KarachiMobileControlsCanvas").GetComponent<Canvas>()
                : null;
            if (mobileCanvas != null)
                RemoveChild(mobileCanvas.transform, "KarachiPauseButton");

            GameObject hudRoot = CreateRect("KarachiHUDRoot", canvas.transform);
            RectTransform hudRect = hudRoot.GetComponent<RectTransform>();
            hudRect.anchorMin = Vector2.zero;
            hudRect.anchorMax = Vector2.one;
            hudRect.offsetMin = Vector2.zero;
            hudRect.offsetMax = Vector2.zero;

            Text money = CreateText(hudRoot.transform, "MoneyHUD", "CASH  PKR 0", 22,
                TextAnchor.MiddleLeft, new Color(1f, 0.66f, 0.34f));
            SetHudRect(money.rectTransform, new Vector2(0f, 1f), new Vector2(0f, 1f),
                new Vector2(24f, -22f), new Vector2(360f, 48f));

            Text environment = CreateText(hudRoot.transform, "EnvironmentHUD",
                "KARACHI  |  GOLDEN  |  CLEAR", 16, TextAnchor.MiddleCenter, Color.white);
            SetHudRect(environment.rectTransform, new Vector2(0.5f, 1f), new Vector2(0.5f, 1f),
                new Vector2(0f, -22f), new Vector2(520f, 42f));

            Text mode = CreateText(hudRoot.transform, "ModeHUD", "ON FOOT  |  FREE ROAM", 15,
                TextAnchor.MiddleCenter, new Color(0.90f, 0.92f, 0.94f));
            SetHudRect(mode.rectTransform, new Vector2(0.5f, 0f), new Vector2(0.5f, 0f),
                new Vector2(0f, 92f), new Vector2(320f, 32f));

            Text speed = CreateText(hudRoot.transform, "SpeedHUD", "000 KM/H", 38,
                TextAnchor.MiddleCenter, new Color(1f, 0.52f, 0.20f));
            SetHudRect(speed.rectTransform, new Vector2(0.5f, 0f), new Vector2(0.5f, 0f),
                new Vector2(0f, 42f), new Vector2(320f, 58f));

            // Keep the touch pause control above the full-screen camera-look area.
            Transform pauseParent = mobileCanvas != null ? mobileCanvas.transform : canvas.transform;
            GameObject pauseObject = CreateRect("KarachiPauseButton", pauseParent);
            RectTransform pauseRect = pauseObject.GetComponent<RectTransform>();
            pauseRect.anchorMin = new Vector2(1f, 1f);
            pauseRect.anchorMax = new Vector2(1f, 1f);
            pauseRect.pivot = new Vector2(1f, 1f);
            pauseRect.anchoredPosition = new Vector2(-24f, -78f);
            pauseRect.sizeDelta = new Vector2(150f, 48f);
            Button pauseButton = AddButtonVisual(pauseObject, "PAUSE");

            KarachiRuntimeHudController controller = canvas.GetComponent<KarachiRuntimeHudController>();
            if (controller == null)
                controller = Undo.AddComponent<KarachiRuntimeHudController>(canvas.gameObject);
            controller.hudRoot = hudRoot;
            controller.moneyText = money;
            controller.environmentText = environment;
            controller.modeText = mode;
            controller.speedText = speed;
            controller.pauseButton = pauseButton;
            controller.Initialize();

            EditorSceneManager.MarkSceneDirty(canvas.gameObject.scene);
            EditorSceneManager.SaveScene(canvas.gameObject.scene);
            Selection.activeGameObject = pauseObject;
            Debug.Log("[Karachi HUD] Generated cash/environment/mode/speed HUD and a mobile pause button. The existing KarachiCameraRig owns the pause/settings/controls/credits pages.");
        }

        private static void EnsureInputSystemEventSystem()
        {
            EventSystem eventSystem = Object.FindAnyObjectByType<EventSystem>();
            if (eventSystem == null)
            {
                GameObject eventObject = new GameObject("KarachiEventSystem",
                    typeof(EventSystem), typeof(InputSystemUIInputModule));
                Undo.RegisterCreatedObjectUndo(eventObject, "Create Karachi Event System");
                return;
            }

            StandaloneInputModule legacy = eventSystem.GetComponent<StandaloneInputModule>();
            if (legacy != null)
                Undo.DestroyObjectImmediate(legacy);
            if (eventSystem.GetComponent<InputSystemUIInputModule>() == null)
                Undo.AddComponent<InputSystemUIInputModule>(eventSystem.gameObject);
        }

        private static void RemoveChild(Transform parent, string name)
        {
            Transform child = parent.Find(name);
            if (child != null)
                Undo.DestroyObjectImmediate(child.gameObject);
        }

        private static void SetHudRect(RectTransform rect, Vector2 anchorMin, Vector2 anchorMax,
            Vector2 position, Vector2 size)
        {
            rect.anchorMin = anchorMin;
            rect.anchorMax = anchorMax;
            rect.pivot = new Vector2(anchorMin.x, anchorMin.y);
            rect.anchoredPosition = position;
            rect.sizeDelta = size;
        }

        private static GameObject CreateRect(string name, Transform parent)
        {
            GameObject go = new GameObject(name, typeof(RectTransform));
            Undo.RegisterCreatedObjectUndo(go, "Create " + name);
            go.transform.SetParent(parent, false);
            return go;
        }

        private static Text CreateText(Transform parent, string name, string value,
            int fontSize, TextAnchor alignment, Color color)
        {
            GameObject go = CreateRect(name, parent);
            Text text = go.AddComponent<Text>();
            text.font = Resources.GetBuiltinResource<Font>("Arial.ttf");
            text.text = value;
            text.fontSize = fontSize;
            text.alignment = alignment;
            text.color = color;
            text.horizontalOverflow = HorizontalWrapMode.Wrap;
            text.verticalOverflow = VerticalWrapMode.Truncate;
            text.raycastTarget = false;
            return text;
        }

        private static Button AddButtonVisual(GameObject go, string label)
        {
            Image image = go.AddComponent<Image>();
            image.color = new Color(0.96f, 0.34f, 0.08f, 1f);
            Button button = go.AddComponent<Button>();
            button.targetGraphic = image;
            Text text = CreateText(go.transform, "Label", label, 16,
                TextAnchor.MiddleCenter, Color.white);
            RectTransform rect = text.rectTransform;
            rect.anchorMin = Vector2.zero;
            rect.anchorMax = Vector2.one;
            rect.offsetMin = Vector2.zero;
            rect.offsetMax = Vector2.zero;
            return button;
        }
    }
}