using Karachi.UI;
using UnityEditor;
using UnityEditor.Events;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.EventSystems;
using UnityEngine.InputSystem.UI;
using UnityEngine.UI;

namespace Karachi.Editor
{
    /// <summary>
    /// Creates the full-city OSM map UI in the currently open gameplay scene.
    /// The player Transform is assigned automatically when a GameObject uses
    /// the built-in Player tag; otherwise assign it in the Inspector.
    /// </summary>
    public static class KarachiWorldMapSetup
    {
        private const string MapTexturePath = "Assets/Karachi/Textures/GreaterKarachiWorldMap.png";
        private const string MapMetadataPath = "Assets/Karachi/Data/Osm/map-manifest.json";

        [MenuItem("Tools/Karachi/7. Create Full-City World Map UI")]
        public static void CreateFullCityMapUi()
        {
            Texture2D mapTexture = AssetDatabase.LoadAssetAtPath<Texture2D>(MapTexturePath);
            TextAsset mapMetadata = AssetDatabase.LoadAssetAtPath<TextAsset>(MapMetadataPath);

            if (mapTexture == null || mapMetadata == null)
            {
                EditorUtility.DisplayDialog(
                    "Karachi World Map",
                    "The generated Greater Karachi map atlas or its map-manifest.json is missing. " +
                    "Run the OSM extraction/map build workflow and let Unity import the assets first.",
                    "OK");
                return;
            }

            if (GameObject.Find("KarachiFullMapPanel") != null)
            {
                EditorUtility.DisplayDialog(
                    "Karachi World Map",
                    "KarachiFullMapPanel already exists in this scene. Select it and edit its references instead of creating a duplicate.",
                    "OK");
                return;
            }

            Canvas canvas = FindOrCreateCanvas();
            EnsureInputSystemEventSystem();

            GameObject panel = CreateUiObject("KarachiFullMapPanel", canvas.transform);
            RectTransform panelRect = panel.GetComponent<RectTransform>();
            panelRect.anchorMin = new Vector2(0.025f, 0.035f);
            panelRect.anchorMax = new Vector2(0.975f, 0.965f);
            panelRect.offsetMin = Vector2.zero;
            panelRect.offsetMax = Vector2.zero;

            Image panelBackground = panel.AddComponent<Image>();
            panelBackground.color = new Color(0.035f, 0.055f, 0.075f, 0.98f);
            panelBackground.raycastTarget = true;

            CanvasGroup canvasGroup = panel.AddComponent<CanvasGroup>();
            canvasGroup.alpha = 0f;
            canvasGroup.interactable = false;
            canvasGroup.blocksRaycasts = false;

            GameObject mapObject = CreateUiObject("GreaterKarachiMap", panel.transform);
            RectTransform mapRect = mapObject.GetComponent<RectTransform>();
            mapRect.anchorMin = new Vector2(0.025f, 0.10f);
            mapRect.anchorMax = new Vector2(0.975f, 0.88f);
            mapRect.offsetMin = Vector2.zero;
            mapRect.offsetMax = Vector2.zero;

            RawImage mapImage = mapObject.AddComponent<RawImage>();
            mapImage.texture = mapTexture;
            mapImage.color = Color.white;
            mapImage.raycastTarget = true;
            mapImage.uvRect = new Rect(0f, 0f, 1f, 1f);

            // Keep the atlas' real geographic aspect ratio; never stretch the city
            // wider or taller to fill an arbitrary monitor aspect ratio.
            AspectRatioFitter aspect = mapObject.AddComponent<AspectRatioFitter>();
            aspect.aspectMode = AspectRatioFitter.AspectMode.FitInParent;
            aspect.aspectRatio = (float)mapTexture.width / Mathf.Max(1, mapTexture.height);

            var mapController = mapObject.AddComponent<KarachiWorldMapController>();
            mapController.mapPanel = panel;
            mapController.mapCanvasGroup = canvasGroup;
            mapController.mapImage = mapImage;
            mapController.atlasMetadata = mapMetadata;
            mapController.showMapOnStart = false;
            mapController.allowClickToSelectDestination = true;

            GameObject routeObject = CreateUiObject("RouteOverlay", mapObject.transform);
            RectTransform routeRect = routeObject.GetComponent<RectTransform>();
            Stretch(routeRect);
            var routeGraphic = routeObject.AddComponent<KarachiMapRouteGraphic>();
            routeGraphic.raycastTarget = false;
            mapController.routeGraphic = routeGraphic;

            RectTransform playerMarker = CreateMarker(
                "PlayerMarker", mapObject.transform, new Color(0.1f, 0.95f, 0.55f, 1f), 20f);
            RectTransform destinationMarker = CreateMarker(
                "DestinationMarker", mapObject.transform, new Color(1f, 0.47f, 0.08f, 1f), 18f);
            mapController.playerMarker = playerMarker;
            mapController.destinationMarker = destinationMarker;

            Text title = CreateText("MapTitle", panel.transform, "GREATER KARACHI", 24, FontStyle.Bold);
            SetAnchors(title.rectTransform, new Vector2(0.025f, 0.91f), new Vector2(0.55f, 0.985f));
            title.alignment = TextAnchor.MiddleLeft;

            Text mapHint = CreateText(
                "MapHint", panel.transform,
                "Click anywhere on the map to choose a destination", 14, FontStyle.Normal);
            SetAnchors(mapHint.rectTransform, new Vector2(0.025f, 0.025f), new Vector2(0.70f, 0.095f));
            mapHint.alignment = TextAnchor.MiddleLeft;
            mapHint.color = new Color(0.82f, 0.86f, 0.90f, 1f);

            Text statusText = CreateText(
                "NavigationStatus", panel.transform,
                "Assign the Player Transform, then press LOAD ROADS.", 14, FontStyle.Normal);
            SetAnchors(statusText.rectTransform, new Vector2(0.40f, 0.025f), new Vector2(0.78f, 0.095f));
            statusText.alignment = TextAnchor.MiddleCenter;
            statusText.color = new Color(0.92f, 0.93f, 0.96f, 1f);

            GameObject navigatorObject = new GameObject("KarachiRoadNavigator");
            Undo.RegisterCreatedObjectUndo(navigatorObject, "Create Karachi Road Navigator");
            var navigator = navigatorObject.AddComponent<KarachiRoadNavigator>();
            navigator.mapController = mapController;
            navigator.statusText = statusText;
            navigator.buildOnStart = false;
            navigator.sectorsPerFrame = 2;
            navigator.maxRoadSnapDistance = 20f;
            navigator.maxAStarIterations = 500000;

            Transform player = FindPlayerTransform();
            if (player != null)
            {
                navigator.playerTransform = player;
                mapController.playerTransform = player;
            }

            Button loadButton = CreateButton(
                "LoadRoadsButton", panel.transform, "LOAD ROADS",
                new Vector2(0.70f, 0.91f), new Vector2(0.86f, 0.985f));
            UnityEventTools.AddPersistentListener(loadButton.onClick, navigator.BeginBuild);

            Button closeButton = CreateButton(
                "CloseMapButton", panel.transform, "CLOSE",
                new Vector2(0.87f, 0.91f), new Vector2(0.975f, 0.985f));
            UnityEventTools.AddPersistentListener(closeButton.onClick, mapController.ToggleMap);

            Button toggleButton = CreateButton(
                "OpenMapButton", canvas.transform, "MAP",
                new Vector2(1f, 0f), new Vector2(1f, 0f));
            RectTransform toggleRect = toggleButton.GetComponent<RectTransform>();
            toggleRect.pivot = new Vector2(1f, 0f);
            toggleRect.sizeDelta = new Vector2(132f, 54f);
            toggleRect.anchoredPosition = new Vector2(-28f, 28f);
            UnityEventTools.AddPersistentListener(toggleButton.onClick, mapController.ToggleMap);

            EditorSceneManager.MarkSceneDirty(panel.scene);
            Selection.activeGameObject = panel;

            string playerMessage = player != null
                ? $"Player assigned: {player.name}. Open the map and press LOAD ROADS."
                : "No GameObject with the Player tag was found. Assign Player Transform on both map components before routing.";

            EditorUtility.DisplayDialog(
                "Greater Karachi Map UI Created",
                "The atlas, player/destination markers, route overlay, map toggle and road navigator have been added to the current scene.\n\n" +
                playerMessage + "\n\nSave the scene.",
                "OK");
        }

        private static Canvas FindOrCreateCanvas()
        {
            Canvas[] canvases = Object.FindObjectsByType<Canvas>(FindObjectsSortMode.None);
            for (int i = 0; i < canvases.Length; i++)
            {
                if (canvases[i].isRootCanvas && canvases[i].renderMode == RenderMode.ScreenSpaceOverlay)
                    return canvases[i];
            }

            GameObject canvasObject = new GameObject(
                "KarachiMapCanvas",
                typeof(RectTransform),
                typeof(Canvas),
                typeof(CanvasScaler),
                typeof(GraphicRaycaster));
            Undo.RegisterCreatedObjectUndo(canvasObject, "Create Karachi Map Canvas");

            Canvas canvas = canvasObject.GetComponent<Canvas>();
            canvas.renderMode = RenderMode.ScreenSpaceOverlay;
            canvas.sortingOrder = 50;

            CanvasScaler scaler = canvasObject.GetComponent<CanvasScaler>();
            scaler.uiScaleMode = CanvasScaler.ScaleMode.ScaleWithScreenSize;
            scaler.referenceResolution = new Vector2(1920f, 1080f);
            scaler.matchWidthOrHeight = 0.5f;
            return canvas;
        }

        private static void EnsureInputSystemEventSystem()
        {
            EventSystem eventSystem = Object.FindAnyObjectByType<EventSystem>();
            if (eventSystem == null)
            {
                GameObject eventObject = new GameObject(
                    "EventSystem",
                    typeof(EventSystem),
                    typeof(InputSystemUIInputModule));
                Undo.RegisterCreatedObjectUndo(eventObject, "Create UI Event System");
                eventSystem = eventObject.GetComponent<EventSystem>();
            }

            var inputModule = eventSystem.GetComponent<InputSystemUIInputModule>();
            if (inputModule == null)
            {
                // The project uses the new Input System. Disable an old Standalone
                // module if present so EventSystem does not arbitrate two input backends.
                var legacyModule = eventSystem.GetComponent<StandaloneInputModule>();
                if (legacyModule != null)
                {
                    Undo.RecordObject(legacyModule, "Disable Legacy UI Input Module");
                    legacyModule.enabled = false;
                }

                inputModule = eventSystem.gameObject.AddComponent<InputSystemUIInputModule>();
            }

            // Programmatic AddComponent normally assigns defaults on enable, but
            // explicitly ensure an existing EventSystem has usable UI actions too.
            if (inputModule.actionsAsset == null)
                inputModule.AssignDefaultActions();

            EditorUtility.SetDirty(inputModule);
        }

        private static Transform FindPlayerTransform()
        {
            try
            {
                GameObject player = GameObject.FindGameObjectWithTag("Player");
                if (player != null) return player.transform;
            }
            catch (UnityException)
            {
                // The project may not define the built-in Player tag in TagManager.
            }
            return null;
        }

        private static GameObject CreateUiObject(string name, Transform parent)
        {
            GameObject go = new GameObject(name, typeof(RectTransform));
            Undo.RegisterCreatedObjectUndo(go, $"Create {name}");
            go.transform.SetParent(parent, false);
            return go;
        }

        private static void Stretch(RectTransform rect)
        {
            rect.anchorMin = Vector2.zero;
            rect.anchorMax = Vector2.one;
            rect.offsetMin = Vector2.zero;
            rect.offsetMax = Vector2.zero;
            rect.pivot = new Vector2(0.5f, 0.5f);
        }

        private static void SetAnchors(RectTransform rect, Vector2 min, Vector2 max)
        {
            rect.anchorMin = min;
            rect.anchorMax = max;
            rect.offsetMin = Vector2.zero;
            rect.offsetMax = Vector2.zero;
        }

        private static RectTransform CreateMarker(string name, Transform parent, Color color, float size)
        {
            GameObject markerObject = CreateUiObject(name, parent);
            RectTransform rect = markerObject.GetComponent<RectTransform>();
            rect.anchorMin = new Vector2(0.5f, 0.5f);
            rect.anchorMax = new Vector2(0.5f, 0.5f);
            rect.pivot = new Vector2(0.5f, 0.5f);
            rect.sizeDelta = new Vector2(size, size);

            Image image = markerObject.AddComponent<Image>();
            image.color = color;
            image.raycastTarget = false;
            return rect;
        }

        private static Text CreateText(string name, Transform parent, string value, int size, FontStyle style)
        {
            GameObject textObject = CreateUiObject(name, parent);
            Text text = textObject.AddComponent<Text>();
            text.font = Resources.GetBuiltinResource<Font>("Arial.ttf");
            if (text.font == null)
                text.font = Resources.GetBuiltinResource<Font>("LegacyRuntime.ttf");
            text.text = value;
            text.fontSize = size;
            text.fontStyle = style;
            text.color = Color.white;
            text.raycastTarget = false;
            return text;
        }

        private static Button CreateButton(
            string name,
            Transform parent,
            string label,
            Vector2 anchorMin,
            Vector2 anchorMax)
        {
            GameObject buttonObject = CreateUiObject(name, parent);
            RectTransform rect = buttonObject.GetComponent<RectTransform>();
            SetAnchors(rect, anchorMin, anchorMax);

            Image image = buttonObject.AddComponent<Image>();
            image.color = new Color(0.96f, 0.36f, 0.08f, 0.98f);

            Button button = buttonObject.AddComponent<Button>();
            button.targetGraphic = image;

            Text text = CreateText("Label", buttonObject.transform, label, 15, FontStyle.Bold);
            RectTransform labelRect = text.rectTransform;
            Stretch(labelRect);
            text.alignment = TextAnchor.MiddleCenter;

            return button;
        }
    }
}
