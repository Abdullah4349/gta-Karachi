using Karachi.UI;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.EventSystems;
using UnityEngine.InputSystem.UI;
using UnityEngine.UI;

namespace Karachi.Editor
{
    /// <summary>Generates a mobile-friendly pause button, settings panel and controls shortcut.</summary>
    public static class KarachiPauseMenuSetup
    {
        private const string MainScenePath = "Assets/Scenes/Karachi_Main.unity";

        [MenuItem("Tools/Karachi/Stage 4/Generate HUD Pause and Settings UI")]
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
                var canvasObject = new GameObject("KarachiRuntimeCanvas",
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

            EventSystem eventSystem = Object.FindAnyObjectByType<EventSystem>();
            if (eventSystem == null)
            {
                var eventSystemObject = new GameObject("KarachiEventSystem",
                    typeof(EventSystem), typeof(InputSystemUIInputModule));
                Undo.RegisterCreatedObjectUndo(eventSystemObject, "Create Karachi EventSystem");
            }
            else
            {
                StandaloneInputModule legacyModule = eventSystem.GetComponent<StandaloneInputModule>();
                if (legacyModule != null)
                    Undo.DestroyObjectImmediate(legacyModule);
                if (eventSystem.GetComponent<InputSystemUIInputModule>() == null)
                    Undo.AddComponent<InputSystemUIInputModule>(eventSystem.gameObject);
            }

            Transform oldPanel = canvas.transform.Find("KarachiPauseMenuRoot");
            if (oldPanel != null) Undo.DestroyObjectImmediate(oldPanel.gameObject);
            Transform oldHud = canvas.transform.Find("KarachiHUDRoot");
            if (oldHud != null) Undo.DestroyObjectImmediate(oldHud.gameObject);
            Transform oldButton = canvas.transform.Find("KarachiPauseButton");
            if (oldButton != null) Undo.DestroyObjectImmediate(oldButton.gameObject);

            KarachiPauseMenuController oldController = canvas.GetComponent<KarachiPauseMenuController>();
            if (oldController != null) Undo.DestroyObjectImmediate(oldController);
            KarachiRuntimeHudController oldHudController = canvas.GetComponent<KarachiRuntimeHudController>();
            if (oldHudController != null) Undo.DestroyObjectImmediate(oldHudController);

            GameObject panel = CreateRect("KarachiPauseMenuRoot", canvas.transform);
            RectTransform panelRect = panel.GetComponent<RectTransform>();
            panelRect.anchorMin = new Vector2(0.5f, 0.5f);
            panelRect.anchorMax = new Vector2(0.5f, 0.5f);
            panelRect.pivot = new Vector2(0.5f, 0.5f);
            panelRect.anchoredPosition = Vector2.zero;
            panelRect.sizeDelta = new Vector2(640f, 700f);
            Image panelImage = panel.AddComponent<Image>();
            panelImage.color = new Color(0.025f, 0.04f, 0.06f, 0.97f);

            VerticalLayoutGroup panelLayout = panel.AddComponent<VerticalLayoutGroup>();
            panelLayout.padding = new RectOffset(22, 22, 18, 18);
            panelLayout.spacing = 10f;
            panelLayout.childAlignment = TextAnchor.UpperCenter;
            panelLayout.childControlWidth = true;
            panelLayout.childControlHeight = true;
            panelLayout.childForceExpandWidth = true;
            panelLayout.childForceExpandHeight = false;

            Text title = CreateText(panel.transform, "PauseTitle", "KARACHI STREETS  |  PAUSED",
                24, TextAnchor.MiddleCenter, Color.white);
            title.gameObject.AddComponent<LayoutElement>().preferredHeight = 46f;

            Text subtitle = CreateText(panel.transform, "PauseSubtitle",
                "Your session is paused. Change settings or resume free roam.", 14,
                TextAnchor.MiddleCenter, new Color(0.76f, 0.84f, 0.90f));
            subtitle.gameObject.AddComponent<LayoutElement>().preferredHeight = 32f;

            var graphics = CreateSettingRow(panel.transform, "Graphics Quality", "Change");
            var time = CreateSettingRow(panel.transform, "Time of Day", "Change");
            var weather = CreateSettingRow(panel.transform, "Weather", "Change");
            var radio = CreateSettingRow(panel.transform, "Radio Station", "Change");

            Toggle mute = CreateToggleRow(panel.transform, "Mute audio");
            Toggle autoCycle = CreateToggleRow(panel.transform, "Automatic time cycle");

            Button controls = CreateButton(panel.transform, "ControlsButton", "Controls & Rebinding", 48f);
            Button resume = CreateButton(panel.transform, "ResumeButton", "Resume Free Roam", 52f);

            Text status = CreateText(panel.transform, "PauseStatus",
                "Settings are saved automatically.", 13, TextAnchor.MiddleCenter,
                new Color(0.68f, 0.78f, 0.84f));
            status.gameObject.AddComponent<LayoutElement>().preferredHeight = 36f;

            KarachiPauseMenuController controller = Undo.AddComponent<KarachiPauseMenuController>(canvas.gameObject);
            controller.pauseRoot = panel;
            controller.resumeButton = resume;
            controller.controlsButton = controls;
            controller.graphicsButton = graphics.button;
            controller.graphicsValue = graphics.value;
            controller.timeButton = time.button;
            controller.timeValue = time.value;
            controller.weatherButton = weather.button;
            controller.weatherValue = weather.value;
            controller.radioButton = radio.button;
            controller.radioValue = radio.value;
            controller.muteToggle = mute;
            controller.autoCycleToggle = autoCycle;
            controller.statusText = status;
            controller.controlsPanel = canvas.GetComponent<KarachiControlRebindingPanel>();
            controller.Initialize();

            GameObject hudRoot = CreateRect("KarachiHUDRoot", canvas.transform);
            RectTransform hudRootRect = hudRoot.GetComponent<RectTransform>();
            hudRootRect.anchorMin = Vector2.zero;
            hudRootRect.anchorMax = Vector2.one;
            hudRootRect.offsetMin = Vector2.zero;
            hudRootRect.offsetMax = Vector2.zero;

            Text moneyHud = CreateText(hudRoot.transform, "MoneyHUD", "CASH  PKR 0", 22,
                TextAnchor.MiddleLeft, new Color(1f, 0.66f, 0.34f));
            SetHudRect(moneyHud.rectTransform, new Vector2(0f, 1f), new Vector2(0f, 1f),
                new Vector2(24f, -22f), new Vector2(360f, 48f));

            Text environmentHud = CreateText(hudRoot.transform, "EnvironmentHUD", "KARACHI  |  GOLDEN  |  CLEAR", 16,
                TextAnchor.MiddleCenter, Color.white);
            SetHudRect(environmentHud.rectTransform, new Vector2(0.5f, 1f), new Vector2(0.5f, 1f),
                new Vector2(0f, -22f), new Vector2(520f, 42f));

            Text modeHud = CreateText(hudRoot.transform, "ModeHUD", "ON FOOT  |  FREE ROAM", 15,
                TextAnchor.MiddleCenter, new Color(0.90f, 0.92f, 0.94f));
            SetHudRect(modeHud.rectTransform, new Vector2(0.5f, 0f), new Vector2(0.5f, 0f),
                new Vector2(0f, 92f), new Vector2(320f, 32f));

            Text speedHud = CreateText(hudRoot.transform, "SpeedHUD", "000 KM/H", 38,
                TextAnchor.MiddleCenter, new Color(1f, 0.52f, 0.20f));
            SetHudRect(speedHud.rectTransform, new Vector2(0.5f, 0f), new Vector2(0.5f, 0f),
                new Vector2(0f, 42f), new Vector2(320f, 58f));

            KarachiRuntimeHudController hudController = Undo.AddComponent<KarachiRuntimeHudController>(canvas.gameObject);
            hudController.hudRoot = hudRoot;
            hudController.moneyText = moneyHud;
            hudController.environmentText = environmentHud;
            hudController.modeText = modeHud;
            hudController.speedText = speedHud;
            hudController.Initialize();

            GameObject pauseButtonObject = CreateRect("KarachiPauseButton", canvas.transform);
            RectTransform pauseRect = pauseButtonObject.GetComponent<RectTransform>();
            pauseRect.anchorMin = new Vector2(1f, 1f);
            pauseRect.anchorMax = new Vector2(1f, 1f);
            pauseRect.pivot = new Vector2(1f, 1f);
            pauseRect.anchoredPosition = new Vector2(-24f, -78f);
            pauseRect.sizeDelta = new Vector2(150f, 44f);
            Button pauseButton = AddButtonVisual(pauseButtonObject, "PAUSE");
            pauseButton.onClick.AddListener(controller.TogglePause);

            panel.SetActive(false);
            EditorSceneManager.MarkSceneDirty(canvas.gameObject.scene);
            EditorSceneManager.SaveScene(canvas.gameObject.scene);
            Selection.activeGameObject = pauseButtonObject;
            Debug.Log("[Karachi Pause UI] Generated pause/settings panel and on-screen pause button. It uses GameBootstrap settings APIs and saves changes immediately.");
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

        private static (Button button, Text value) CreateSettingRow(Transform parent, string label, string buttonText)
        {
            GameObject row = CreateRect(label.Replace(" ", "") + "Row", parent);
            row.AddComponent<LayoutElement>().preferredHeight = 46f;
            HorizontalLayoutGroup layout = row.AddComponent<HorizontalLayoutGroup>();
            layout.spacing = 10f;
            layout.padding = new RectOffset(6, 6, 2, 2);
            layout.childAlignment = TextAnchor.MiddleCenter;
            layout.childControlWidth = true;
            layout.childControlHeight = true;
            layout.childForceExpandWidth = false;
            layout.childForceExpandHeight = true;

            Text labelText = CreateText(row.transform, "Label", label, 16,
                TextAnchor.MiddleLeft, Color.white);
            labelText.gameObject.AddComponent<LayoutElement>().flexibleWidth = 1f;
            Text value = CreateText(row.transform, "Value", "—", 15,
                TextAnchor.MiddleCenter, new Color(0.96f, 0.58f, 0.28f));
            value.gameObject.AddComponent<LayoutElement>().preferredWidth = 120f;
            Button button = CreateButton(row.transform, "CycleButton", buttonText, 100f);
            return (button, value);
        }

        private static Toggle CreateToggleRow(Transform parent, string label)
        {
            GameObject row = CreateRect(label.Replace(" ", "") + "Row", parent);
            row.AddComponent<LayoutElement>().preferredHeight = 42f;
            HorizontalLayoutGroup layout = row.AddComponent<HorizontalLayoutGroup>();
            layout.spacing = 12f;
            layout.padding = new RectOffset(8, 8, 2, 2);
            layout.childAlignment = TextAnchor.MiddleLeft;
            layout.childControlWidth = true;
            layout.childControlHeight = true;
            layout.childForceExpandWidth = false;
            layout.childForceExpandHeight = true;

            GameObject toggleObject = CreateRect("Toggle", row.transform);
            toggleObject.AddComponent<LayoutElement>().preferredWidth = 34f;
            Image background = toggleObject.AddComponent<Image>();
            background.color = new Color(0.16f, 0.20f, 0.24f, 1f);
            Toggle toggle = toggleObject.AddComponent<Toggle>();
            toggle.targetGraphic = background;

            GameObject checkObject = CreateRect("Checkmark", toggleObject.transform);
            RectTransform checkRect = checkObject.GetComponent<RectTransform>();
            checkRect.anchorMin = new Vector2(0.18f, 0.18f);
            checkRect.anchorMax = new Vector2(0.82f, 0.82f);
            checkRect.offsetMin = Vector2.zero;
            checkRect.offsetMax = Vector2.zero;
            Image check = checkObject.AddComponent<Image>();
            check.color = new Color(1f, 0.40f, 0.10f, 1f);
            toggle.graphic = check;

            Text labelText = CreateText(row.transform, "Label", label, 16,
                TextAnchor.MiddleLeft, Color.white);
            labelText.gameObject.AddComponent<LayoutElement>().flexibleWidth = 1f;
            return toggle;
        }

        private static Button CreateButton(Transform parent, string name, string label, float height)
        {
            GameObject buttonObject = CreateRect(name, parent);
            buttonObject.AddComponent<LayoutElement>().preferredHeight = height;
            return AddButtonVisual(buttonObject, label);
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

        private static GameObject CreateRect(string name, Transform parent)
        {
            var go = new GameObject(name, typeof(RectTransform));
            Undo.RegisterCreatedObjectUndo(go, "Create " + name);
            go.transform.SetParent(parent, false);
            return go;
        }
    }
}