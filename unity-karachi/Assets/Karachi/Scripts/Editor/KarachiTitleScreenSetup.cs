using Karachi.Gameplay;
using Karachi.UI;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.EventSystems;
using UnityEngine.InputSystem.UI;
using UnityEngine.UI;

namespace Karachi.Editor
{
    /// <summary>Generates a minimal title screen for the free-roam entry scene.</summary>
    public static class KarachiTitleScreenSetup
    {
        private const string MainScenePath = "Assets/Scenes/Karachi_Main.unity";

        [MenuItem("Tools/Karachi/Stage 4/Generate Title Screen")]
        public static void Generate()
        {
            if (!EditorSceneManager.SaveCurrentModifiedScenesIfUserWantsTo())
                return;
            EditorSceneManager.OpenScene(MainScenePath, OpenSceneMode.Single);

            GameBootstrap bootstrap = Object.FindAnyObjectByType<GameBootstrap>();
            if (bootstrap == null)
            {
                Debug.LogError("[Karachi Title] GameBootstrap was not found in Karachi_Main.");
                return;
            }

            Canvas canvas = null;
            Canvas[] canvases = Object.FindObjectsByType<Canvas>(FindObjectsSortMode.None);
            for (int i = 0; i < canvases.Length; i++)
            {
                if (canvases[i] == null || canvases[i].name == "KarachiMobileControlsCanvas")
                    continue;
                canvas = canvases[i];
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

            Transform oldRoot = canvas.transform.Find("KarachiTitleScreenRoot");
            if (oldRoot != null) Undo.DestroyObjectImmediate(oldRoot.gameObject);

            GameObject root = CreateRect("KarachiTitleScreenRoot", canvas.transform);
            RectTransform rootRect = root.GetComponent<RectTransform>();
            rootRect.anchorMin = Vector2.zero;
            rootRect.anchorMax = Vector2.one;
            rootRect.offsetMin = Vector2.zero;
            rootRect.offsetMax = Vector2.zero;

            Image backdrop = root.AddComponent<Image>();
            backdrop.color = new Color(0.015f, 0.025f, 0.04f, 0.96f);

            GameObject panel = CreateRect("TitlePanel", root.transform);
            RectTransform panelRect = panel.GetComponent<RectTransform>();
            panelRect.anchorMin = new Vector2(0.5f, 0.5f);
            panelRect.anchorMax = new Vector2(0.5f, 0.5f);
            panelRect.pivot = new Vector2(0.5f, 0.5f);
            panelRect.anchoredPosition = Vector2.zero;
            panelRect.sizeDelta = new Vector2(650f, 650f);
            Image panelImage = panel.AddComponent<Image>();
            panelImage.color = new Color(0.035f, 0.055f, 0.075f, 0.98f);

            VerticalLayoutGroup layout = panel.AddComponent<VerticalLayoutGroup>();
            layout.padding = new RectOffset(36, 36, 42, 36);
            layout.spacing = 16f;
            layout.childAlignment = TextAnchor.MiddleCenter;
            layout.childControlWidth = true;
            layout.childControlHeight = true;
            layout.childForceExpandWidth = true;
            layout.childForceExpandHeight = false;

            Text eyebrow = CreateText(panel.transform, "TitleEyebrow",
                "AN OPEN-WORLD CITY EXPERIENCE", 15, TextAnchor.MiddleCenter,
                new Color(0.95f, 0.56f, 0.30f));
            eyebrow.gameObject.AddComponent<LayoutElement>().preferredHeight = 30f;

            Text title = CreateText(panel.transform, "TitleHeading",
                "KARACHI\nSTREETS", 52, TextAnchor.MiddleCenter, Color.white);
            title.fontStyle = FontStyle.Bold;
            title.lineSpacing = 0.9f;
            title.gameObject.AddComponent<LayoutElement>().preferredHeight = 150f;

            Text subtitle = CreateText(panel.transform, "TitleSubtitle",
                "Explore the city. Drive its streets. Discover the coast.\nA free-roam experience inspired by Karachi, Pakistan.",
                17, TextAnchor.MiddleCenter, new Color(0.76f, 0.83f, 0.88f));
            subtitle.gameObject.AddComponent<LayoutElement>().preferredHeight = 76f;

            Button start = CreateButton(panel.transform, "StartFreeRoamButton", "START FREE ROAM", 58f);
            Button controls = CreateButton(panel.transform, "TitleControlsButton", "CONTROLS & REBINDING", 52f);
            Button quit = CreateButton(panel.transform, "QuitGameButton", "EXIT GAME", 48f);

            Text status = CreateText(panel.transform, "TitleStatus",
                "Original independent project. OpenStreetMap data © OpenStreetMap contributors.",
                13, TextAnchor.MiddleCenter, new Color(0.62f, 0.70f, 0.76f));
            status.gameObject.AddComponent<LayoutElement>().preferredHeight = 52f;

            KarachiTitleScreenController controller = canvas.GetComponent<KarachiTitleScreenController>();
            if (controller == null)
                controller = Undo.AddComponent<KarachiTitleScreenController>(canvas.gameObject);
            controller.titleRoot = root;
            controller.startButton = start;
            controller.controlsButton = controls;
            controller.quitButton = quit;
            controller.statusText = status;
            controller.controlsPanel = canvas.GetComponent<KarachiControlRebindingPanel>();
            controller.Initialize();

            Undo.RecordObject(bootstrap, "Assign Karachi Title Screen");
            bootstrap.titleScreenController = controller;
            EditorUtility.SetDirty(bootstrap);
            root.SetActive(false);

            EditorSceneManager.MarkSceneDirty(canvas.gameObject.scene);
            EditorSceneManager.SaveScene(canvas.gameObject.scene);
            Selection.activeGameObject = root;
            Debug.Log("[Karachi Title] Generated title screen and assigned it to GameBootstrap. Karachi_Main will now enter Title and wait for Start Free Roam.");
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
            if (legacy != null) Undo.DestroyObjectImmediate(legacy);
            if (eventSystem.GetComponent<InputSystemUIInputModule>() == null)
                Undo.AddComponent<InputSystemUIInputModule>(eventSystem.gameObject);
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

        private static Button CreateButton(Transform parent, string name, string label, float height)
        {
            GameObject go = CreateRect(name, parent);
            go.AddComponent<LayoutElement>().preferredHeight = height;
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