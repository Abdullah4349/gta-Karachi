using System.Collections.Generic;
using Karachi.UI;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.EventSystems;
using UnityEngine.InputSystem.UI;
using UnityEngine.UI;

namespace Karachi.Editor
{
    /// <summary>Generates a runtime controls screen with keyboard and gamepad binding rows.</summary>
    public static class KarachiControlsRebindingSetup
    {
        private const string ScenePath = "Assets/Scenes/Karachi_Main.unity";

        private sealed class RowDefinition
        {
            public string label;
            public string action;
            public int bindingIndex;

            public RowDefinition(string label, string action, int bindingIndex = 0)
            {
                this.label = label;
                this.action = action;
                this.bindingIndex = bindingIndex;
            }
        }

        private static readonly RowDefinition[] Bindings =
        {
            new RowDefinition("Move Stick — Gamepad", "MoveStick", 0),
            new RowDefinition("Move Up — Keyboard", "MoveUp"),
            new RowDefinition("Move Down — Keyboard", "MoveDown"),
            new RowDefinition("Move Left — Keyboard", "MoveLeft"),
            new RowDefinition("Move Right — Keyboard", "MoveRight"),
            new RowDefinition("Jump — Keyboard", "Jump"),
            new RowDefinition("Jump — Gamepad", "Jump", 1),
            new RowDefinition("Sprint — Keyboard", "Sprint"),
            new RowDefinition("Sprint — Gamepad", "Sprint", 1),
            new RowDefinition("Interact — Keyboard", "Interact"),
            new RowDefinition("Interact — Gamepad", "Interact", 1),
            new RowDefinition("Fire — Mouse", "Fire"),
            new RowDefinition("Fire — Gamepad", "Fire", 1),
            new RowDefinition("Reload — Keyboard", "Reload"),
            new RowDefinition("Reload — Gamepad", "Reload", 1),
            new RowDefinition("Handbrake — Keyboard", "Handbrake"),
            new RowDefinition("Handbrake — Gamepad", "Handbrake", 1),
            new RowDefinition("Boost — Keyboard", "Boost"),
            new RowDefinition("Boost — Gamepad", "Boost", 1),
            new RowDefinition("Horn — Keyboard", "Horn"),
            new RowDefinition("Horn — Gamepad", "Horn", 1),
            new RowDefinition("Pause — Keyboard", "Pause"),
            new RowDefinition("Pause — Gamepad", "Pause", 1),
            new RowDefinition("Camera Cycle — Keyboard", "CameraCycle"),
            new RowDefinition("Camera Cycle — Gamepad", "CameraCycle", 1)
        };

        [MenuItem("Tools/Karachi/Stage 1/Generate Controls Rebinding UI")]
        public static void Generate()
        {
            if (!EditorSceneManager.SaveCurrentModifiedScenesIfUserWantsTo())
                return;
            EditorSceneManager.OpenScene(ScenePath, OpenSceneMode.Single);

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

            Transform oldPanel = canvas.transform.Find("KarachiControlsRebindPanel");
            if (oldPanel != null) Undo.DestroyObjectImmediate(oldPanel.gameObject);
            Transform oldOpenButton = canvas.transform.Find("KarachiControlsOpenButton");
            if (oldOpenButton != null) Undo.DestroyObjectImmediate(oldOpenButton.gameObject);

            GameObject panel = CreateRect("KarachiControlsRebindPanel", canvas.transform);
            RectTransform panelRect = panel.GetComponent<RectTransform>();
            panelRect.anchorMin = new Vector2(0.5f, 0.5f);
            panelRect.anchorMax = new Vector2(0.5f, 0.5f);
            panelRect.pivot = new Vector2(0.5f, 0.5f);
            panelRect.anchoredPosition = Vector2.zero;
            panelRect.sizeDelta = new Vector2(660f, 740f);
            Image panelImage = panel.AddComponent<Image>();
            panelImage.color = new Color(0.035f, 0.055f, 0.075f, 0.97f);

            VerticalLayoutGroup layout = panel.AddComponent<VerticalLayoutGroup>();
            layout.padding = new RectOffset(18, 18, 16, 16);
            layout.spacing = 8f;
            layout.childAlignment = TextAnchor.UpperCenter;
            layout.childControlWidth = true;
            layout.childControlHeight = true;
            layout.childForceExpandWidth = true;
            layout.childForceExpandHeight = false;

            Text title = CreateText(panel.transform, "ControlsTitle", "CONTROLS & REBINDING", 24,
                TextAnchor.MiddleCenter, Color.white);
            title.gameObject.AddComponent<LayoutElement>().preferredHeight = 38f;

            Text status = CreateText(panel.transform, "ControlsStatus",
                "Select a binding, then press a key or controller button. Escape cancels.", 14,
                TextAnchor.MiddleCenter, new Color(0.76f, 0.84f, 0.90f));
            status.gameObject.AddComponent<LayoutElement>().preferredHeight = 42f;

            GameObject scrollObject = CreateRect("BindingsScrollView", panel.transform);
            LayoutElement scrollLayout = scrollObject.AddComponent<LayoutElement>();
            scrollLayout.flexibleHeight = 1f;
            scrollLayout.minHeight = 400f;
            Image scrollImage = scrollObject.AddComponent<Image>();
            scrollImage.color = new Color(0.08f, 0.11f, 0.14f, 0.8f);
            ScrollRect scroll = scrollObject.AddComponent<ScrollRect>();
            scroll.horizontal = false;
            scroll.vertical = true;
            scroll.movementType = ScrollRect.MovementType.Clamped;

            GameObject viewport = CreateRect("Viewport", scrollObject.transform);
            RectTransform viewportRect = viewport.GetComponent<RectTransform>();
            viewportRect.anchorMin = Vector2.zero;
            viewportRect.anchorMax = Vector2.one;
            viewportRect.offsetMin = Vector2.zero;
            viewportRect.offsetMax = Vector2.zero;
            viewport.AddComponent<RectMask2D>();
            Image viewportImage = viewport.AddComponent<Image>();
            viewportImage.color = new Color(1f, 1f, 1f, 0.015f);
            viewportImage.raycastTarget = true;

            GameObject content = CreateRect("Content", viewport.transform);
            RectTransform contentRect = content.GetComponent<RectTransform>();
            contentRect.anchorMin = new Vector2(0f, 1f);
            contentRect.anchorMax = new Vector2(1f, 1f);
            contentRect.pivot = new Vector2(0.5f, 1f);
            contentRect.anchoredPosition = Vector2.zero;
            contentRect.sizeDelta = Vector2.zero;
            VerticalLayoutGroup contentLayout = content.AddComponent<VerticalLayoutGroup>();
            contentLayout.padding = new RectOffset(8, 8, 8, 8);
            contentLayout.spacing = 4f;
            contentLayout.childControlWidth = true;
            contentLayout.childControlHeight = true;
            contentLayout.childForceExpandWidth = true;
            contentLayout.childForceExpandHeight = false;
            ContentSizeFitter fitter = content.AddComponent<ContentSizeFitter>();
            fitter.verticalFit = ContentSizeFitter.FitMode.PreferredSize;
            scroll.viewport = viewportRect;
            scroll.content = contentRect;

            var rows = new List<KarachiControlRebindingPanel.RebindRow>();
            for (int i = 0; i < Bindings.Length; i++)
            {
                RowDefinition definition = Bindings[i];
                GameObject row = CreateRect("BindingRow_" + i, content.transform);
                Image rowImage = row.AddComponent<Image>();
                rowImage.color = i % 2 == 0
                    ? new Color(0.12f, 0.16f, 0.20f, 0.92f)
                    : new Color(0.09f, 0.13f, 0.17f, 0.92f);
                LayoutElement rowLayout = row.AddComponent<LayoutElement>();
                rowLayout.preferredHeight = 34f;
                rowLayout.minHeight = 34f;
                HorizontalLayoutGroup rowGroup = row.AddComponent<HorizontalLayoutGroup>();
                rowGroup.padding = new RectOffset(8, 8, 2, 2);
                rowGroup.spacing = 8f;
                rowGroup.childAlignment = TextAnchor.MiddleCenter;
                rowGroup.childControlWidth = true;
                rowGroup.childControlHeight = true;
                rowGroup.childForceExpandWidth = false;
                rowGroup.childForceExpandHeight = true;

                Text label = CreateText(row.transform, "BindingLabel", definition.label, 14,
                    TextAnchor.MiddleLeft, Color.white);
                LayoutElement labelLayout = label.gameObject.AddComponent<LayoutElement>();
                labelLayout.flexibleWidth = 1f;

                Button button = CreateButton(row.transform, "RebindButton", "Rebind", 112f);
                rows.Add(new KarachiControlRebindingPanel.RebindRow
                {
                    actionName = definition.action,
                    bindingIndex = definition.bindingIndex,
                    button = button,
                    label = label
                });
            }

            GameObject footer = CreateRect("ControlsFooter", panel.transform);
            footer.AddComponent<LayoutElement>().preferredHeight = 42f;
            HorizontalLayoutGroup footerLayout = footer.AddComponent<HorizontalLayoutGroup>();
            footerLayout.spacing = 12f;
            footerLayout.childAlignment = TextAnchor.MiddleCenter;
            footerLayout.childControlWidth = true;
            footerLayout.childControlHeight = true;
            footerLayout.childForceExpandWidth = true;
            footerLayout.childForceExpandHeight = true;

            Button reset = CreateButton(footer.transform, "ResetControlsButton", "Reset Defaults", 180f);
            Button close = CreateButton(footer.transform, "CloseControlsButton", "Close", 120f);

            KarachiControlRebindingPanel controller = canvas.GetComponent<KarachiControlRebindingPanel>();
            if (controller == null)
                controller = Undo.AddComponent<KarachiControlRebindingPanel>(canvas.gameObject);
            controller.panelRoot = panel;
            controller.statusText = status;
            controller.closeButton = close;
            controller.resetAllButton = reset;
            controller.rows = rows;
            controller.Initialize();

            GameObject openButtonObject = CreateRect("KarachiControlsOpenButton", canvas.transform);
            RectTransform openRect = openButtonObject.GetComponent<RectTransform>();
            openRect.anchorMin = new Vector2(1f, 1f);
            openRect.anchorMax = new Vector2(1f, 1f);
            openRect.pivot = new Vector2(1f, 1f);
            openRect.anchoredPosition = new Vector2(-24f, -24f);
            openRect.sizeDelta = new Vector2(160f, 44f);
            Button openButton = AddButtonVisual(openButtonObject, "Controls");
            openButton.onClick.AddListener(controller.OpenPanel);

            panel.SetActive(false);
            EditorSceneManager.MarkSceneDirty(canvas.gameObject.scene);
            EditorSceneManager.SaveScene(canvas.gameObject.scene);
            Selection.activeGameObject = openButtonObject;
            Debug.Log("[Karachi Controls] Runtime keyboard/gamepad rebinding panel generated. The controls button appears at the top-right of the main canvas.");
        }

        private static GameObject CreateRect(string name, Transform parent)
        {
            var go = new GameObject(name, typeof(RectTransform));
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

        private static Button CreateButton(Transform parent, string name, string label, float width)
        {
            GameObject go = CreateRect(name, parent);
            go.AddComponent<LayoutElement>().preferredWidth = width;
            Button button = AddButtonVisual(go, label);
            return button;
        }

        private static Button AddButtonVisual(GameObject go, string label)
        {
            Image image = go.AddComponent<Image>();
            image.color = new Color(0.96f, 0.34f, 0.08f, 1f);
            Button button = go.AddComponent<Button>();
            button.targetGraphic = image;
            Text text = CreateText(go.transform, "Label", label, 15, TextAnchor.MiddleCenter, Color.white);
            RectTransform rect = text.rectTransform;
            rect.anchorMin = Vector2.zero;
            rect.anchorMax = Vector2.one;
            rect.offsetMin = Vector2.zero;
            rect.offsetMax = Vector2.zero;
            return button;
        }
    }
}