using System;
using System.IO;
using Karachi.AI;
using Karachi.Audio;
using Karachi.Core;
using Karachi.Gameplay;
using Karachi.GeoOsm;
using Karachi.UI;
using Karachi.Vehicles;
using UnityEditor;
using UnityEditor.Build;
using UnityEditor.Build.Reporting;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.EventSystems;
using UnityEngine.InputSystem.UI;
using UnityEngine.UI;
using Karachi.WorldStreaming;

namespace Karachi.Editor
{
    /// <summary>
    /// One-click menu utilities to configure Unity 6 physics layers/timestep and generate all
    /// ScriptableObject assets (9 Vehicles, 7 Districts, 1 CityDatabase).
    /// </summary>
    public static class KarachiSetupMenus
    {
        private static readonly string[] RequiredLayers =
        {
            "Ground", "Buildings", "Water", "Vehicles", "Traffic", "Police", "Player", "NPC", "Props"
        };

        [MenuItem("Tools/Karachi/1. Configure Physics Layers & Timestep")]
        public static void ConfigureProjectSettings()
        {
            Time.fixedDeltaTime = 0.02f; // 50 Hz physics step matching browser engine
            Time.maximumDeltaTime = 0.06f;

            var tagAsset = AssetDatabase.LoadAllAssetsAtPath("ProjectSettings/TagManager.asset");
            if (tagAsset != null && tagAsset.Length > 0)
            {
                var so = new SerializedObject(tagAsset[0]);
                var layers = so.FindProperty("layers");
                int slot = 8;
                foreach (var name in RequiredLayers)
                {
                    bool exists = false;
                    for (int i = 0; i < layers.arraySize; i++)
                    {
                        if (layers.GetArrayElementAtIndex(i).stringValue == name) { exists = true; break; }
                    }
                    if (exists) continue;
                    while (slot < layers.arraySize && !string.IsNullOrEmpty(layers.GetArrayElementAtIndex(slot).stringValue)) slot++;
                    if (slot < layers.arraySize)
                    {
                        layers.GetArrayElementAtIndex(slot).stringValue = name;
                    }
                }
                so.ApplyModifiedProperties();
            }

            Debug.Log("[KarachiSetup] Configured Fixed Timestep (0.02s) and Karachi physics layers.");
        }

        [MenuItem("Tools/Karachi/2. Generate Default ScriptableObject Assets")]
        public static void GenerateDefaultAssets()
        {
            const string soRoot = "Assets/Karachi/ScriptableObjects";
            Directory.CreateDirectory($"{soRoot}/Vehicles");
            Directory.CreateDirectory($"{soRoot}/Districts");

            // 9 VehicleProfileSO assets
            foreach (var vid in KarachiVehicleDefaults.VehicleOrder)
            {
                string path = $"{soRoot}/Vehicles/Vehicle_{vid}.asset";
                var asset = AssetDatabase.LoadAssetAtPath<VehicleProfileSO>(path);
                if (asset == null)
                {
                    asset = ScriptableObject.CreateInstance<VehicleProfileSO>();
                    AssetDatabase.CreateAsset(asset, path);
                }
                KarachiVehicleDefaults.PopulateProfile(asset, vid);
                EditorUtility.SetDirty(asset);
            }

            // CityDatabaseSO
            string dbPath = $"{soRoot}/KarachiCityDatabase.asset";
            var db = AssetDatabase.LoadAssetAtPath<CityDatabaseSO>(dbPath);
            if (db == null)
            {
                db = ScriptableObject.CreateInstance<CityDatabaseSO>();
                AssetDatabase.CreateAsset(db, dbPath);
            }
            db.districts.Clear();
            // 7 DistrictConfigSO assets
            foreach (var seed in KarachiCityDataDefaults.GetDistrictSeeds())
            {
                string path = $"{soRoot}/Districts/District_{seed.id}.asset";
                var d = AssetDatabase.LoadAssetAtPath<DistrictConfigSO>(path);
                if (d == null)
                {
                    d = ScriptableObject.CreateInstance<DistrictConfigSO>();
                    AssetDatabase.CreateAsset(d, path);
                }
                d.id = seed.id;
                d.displayName = seed.name;
                d.urduName = seed.urdu;
                d.spawnLat = seed.lat;
                d.spawnLng = seed.lng;
                d.spawnPosition = GeoProjection.Wgs84ToUnity(seed.lat, seed.lng);
                d.spawnHeadingRad = seed.headingRad;
                d.description = seed.description;
                Vector3 min = d.spawnPosition + new Vector3(seed.minOffset.x, -5f, seed.minOffset.y);
                Vector3 max = d.spawnPosition + new Vector3(seed.maxOffset.x, 80f, seed.maxOffset.y);
                d.bounds = new Bounds((min + max) * 0.5f, max - min);
                EditorUtility.SetDirty(d);
                db.districts.Add(d);
            }

            db.neighborhoods = KarachiCityDataDefaults.GetNeighborhoods();
            db.npcContacts = KarachiCityDataDefaults.GetNpcContacts();
            db.landmarks = KarachiCityDataDefaults.GetLandmarks();
            db.hospitalRespawns = KarachiCityDataDefaults.GetHospitalRespawns();
            db.thanaRespawns = KarachiCityDataDefaults.GetThanaRespawns();
            EditorUtility.SetDirty(db);

            AssetDatabase.SaveAssets();
            AssetDatabase.Refresh();
            Debug.Log("[KarachiSetup] Generated 9 VehicleProfileSO, 7 DistrictConfigSO, and KarachiCityDatabase assets.");
        }

        [MenuItem("Tools/Karachi/Stage 6/Generate and Assign Streaming Profile")]
        public static void GenerateAndAssignStreamingProfile()
        {
            const string scenePath = "Assets/Scenes/Karachi_Main.unity";
            const string folder = "Assets/Karachi/ScriptableObjects/Streaming";
            const string assetPath = folder + "/KarachiWorldStreamingProfile.asset";

            if (!EditorSceneManager.SaveCurrentModifiedScenesIfUserWantsTo())
                return;

            EditorSceneManager.OpenScene(scenePath, OpenSceneMode.Single);
            WorldStreamer streamer = UnityEngine.Object.FindAnyObjectByType<WorldStreamer>();
            if (streamer == null)
            {
                Debug.LogError("[KarachiSetup] WorldStreamer was not found in Karachi_Main.");
                return;
            }

            if (!AssetDatabase.IsValidFolder(folder))
            {
                if (!AssetDatabase.IsValidFolder("Assets/Karachi/ScriptableObjects"))
                    AssetDatabase.CreateFolder("Assets/Karachi", "ScriptableObjects");
                AssetDatabase.CreateFolder("Assets/Karachi/ScriptableObjects", "Streaming");
            }

            WorldStreamingProfileSO profile =
                AssetDatabase.LoadAssetAtPath<WorldStreamingProfileSO>(assetPath);
            if (profile == null)
            {
                profile = ScriptableObject.CreateInstance<WorldStreamingProfileSO>();
                AssetDatabase.CreateAsset(profile, assetPath);
            }

            Undo.RecordObject(streamer, "Assign Karachi World Streaming Profile");
            streamer.streamingProfile = profile;
            streamer.ApplyStreamingProfile();
            EditorUtility.SetDirty(profile);
            EditorUtility.SetDirty(streamer);
            EditorSceneManager.MarkSceneDirty(streamer.gameObject.scene);
            AssetDatabase.SaveAssets();
            EditorSceneManager.SaveScene(streamer.gameObject.scene);
            Selection.activeObject = profile;
            EditorGUIUtility.PingObject(profile);
            Debug.Log("[KarachiSetup] Platform-specific sector radii, batching and collision residency profile generated and assigned.");
        }

        [MenuItem("Tools/Karachi/Stage 5/Setup City Life Systems")]
        public static void SetupCityLifeSystems()
        {
            const string scenePath = "Assets/Scenes/Karachi_Main.unity";
            const string profileFolder = "Assets/Karachi/ScriptableObjects/CityLife";
            const string profilePath = profileFolder + "/KarachiCityLifeProfile.asset";

            if (!EditorSceneManager.SaveCurrentModifiedScenesIfUserWantsTo())
                return;

            EditorSceneManager.OpenScene(scenePath, OpenSceneMode.Single);
            GameBootstrap bootstrap = UnityEngine.Object.FindAnyObjectByType<GameBootstrap>();
            if (bootstrap == null)
            {
                Debug.LogError("[KarachiSetup] GameBootstrap was not found in Karachi_Main. No city-life systems were added.");
                return;
            }

            if (!AssetDatabase.IsValidFolder(profileFolder))
            {
                if (!AssetDatabase.IsValidFolder("Assets/Karachi/ScriptableObjects"))
                    AssetDatabase.CreateFolder("Assets/Karachi", "ScriptableObjects");
                AssetDatabase.CreateFolder("Assets/Karachi/ScriptableObjects", "CityLife");
            }

            CityLifeProfileSO profile = AssetDatabase.LoadAssetAtPath<CityLifeProfileSO>(profilePath);
            if (profile == null)
            {
                profile = ScriptableObject.CreateInstance<CityLifeProfileSO>();
                AssetDatabase.CreateAsset(profile, profilePath);
            }

            Undo.RecordObject(bootstrap, "Setup Karachi City Life Systems");

            // Prefer a component already attached to the composition root. This makes the
            // setup idempotent even when a prior run added the component but did not persist
            // the GameBootstrap field reference.
            TrafficManager trafficManager = bootstrap.GetComponent<TrafficManager>();
            if (trafficManager == null) trafficManager = bootstrap.trafficManager;
            if (trafficManager == null)
                trafficManager = Undo.AddComponent<TrafficManager>(bootstrap.gameObject);
            bootstrap.trafficManager = trafficManager;

            PedestrianManager pedestrianManager = bootstrap.GetComponent<PedestrianManager>();
            if (pedestrianManager == null) pedestrianManager = bootstrap.pedestrianManager;
            if (pedestrianManager == null)
                pedestrianManager = Undo.AddComponent<PedestrianManager>(bootstrap.gameObject);
            bootstrap.pedestrianManager = pedestrianManager;

            if (bootstrap.skyController == null)
                bootstrap.skyController = bootstrap.GetComponent<KarachiSkyController>();
            if (bootstrap.skyController == null)
                bootstrap.skyController = Undo.AddComponent<KarachiSkyController>(bootstrap.gameObject);

            if (bootstrap.audioManager == null)
                bootstrap.audioManager = bootstrap.GetComponent<KarachiAudioManager>();
            if (bootstrap.audioManager == null)
                bootstrap.audioManager = Undo.AddComponent<KarachiAudioManager>(bootstrap.gameObject);

            if (bootstrap.navMeshStreamer == null)
                bootstrap.navMeshStreamer = bootstrap.GetComponent<KarachiNavMeshStreamer>();
            if (bootstrap.navMeshStreamer == null)
                bootstrap.navMeshStreamer = Undo.AddComponent<KarachiNavMeshStreamer>(bootstrap.gameObject);
            bootstrap.navMeshStreamer.playerTransform = bootstrap.playerController != null
                ? bootstrap.playerController.transform : null;
            bootstrap.navMeshStreamer.worldStreamer = bootstrap.worldStreamer;
            bootstrap.navMeshStreamer.desktopNavMeshVolume = profile.desktopNavMeshVolume;
            bootstrap.navMeshStreamer.mobileNavMeshVolume = profile.mobileNavMeshVolume;
            bootstrap.navMeshStreamer.navMeshRefreshDelaySeconds = profile.navMeshRefreshDelaySeconds;

            Light sun = GameObject.Find("Directional Light") != null
                ? GameObject.Find("Directional Light").GetComponent<Light>()
                : null;
            bootstrap.skyController.sunLight = sun;

            Transform moonTransform = bootstrap.transform.Find("KarachiMoonLight");
            if (moonTransform == null)
            {
                GameObject moonObject = new GameObject("KarachiMoonLight");
                Undo.RegisterCreatedObjectUndo(moonObject, "Create Karachi Moon Light");
                moonObject.transform.SetParent(bootstrap.transform, false);
                moonTransform = moonObject.transform;
            }
            Light moon = moonTransform.GetComponent<Light>();
            if (moon == null) moon = Undo.AddComponent<Light>(moonTransform.gameObject);
            moon.type = LightType.Directional;
            moon.color = new Color(0.55f, 0.68f, 0.95f);
            moon.intensity = 0.32f;
            bootstrap.skyController.moonLight = moon;
            bootstrap.skyController.autoCycle = true;

            string[] trafficGuids = AssetDatabase.FindAssets("t:Prefab", new[] { "Assets/Karachi/Prefabs/Traffic" });
            if (trafficGuids.Length > 0)
            {
                bootstrap.trafficManager.trafficPrefabs.Clear();
                foreach (string guid in trafficGuids)
                {
                    GameObject prefab = AssetDatabase.LoadAssetAtPath<GameObject>(AssetDatabase.GUIDToAssetPath(guid));
                    if (prefab != null) bootstrap.trafficManager.trafficPrefabs.Add(prefab);
                }
            }

            string[] pedestrianGuids = AssetDatabase.FindAssets("t:Prefab", new[] { "Assets/Karachi/Prefabs/Pedestrians" });
            if (pedestrianGuids.Length > 0)
            {
                bootstrap.pedestrianManager.pedestrianPrefabs.Clear();
                foreach (string guid in pedestrianGuids)
                {
                    GameObject prefab = AssetDatabase.LoadAssetAtPath<GameObject>(AssetDatabase.GUIDToAssetPath(guid));
                    if (prefab != null) bootstrap.pedestrianManager.pedestrianPrefabs.Add(prefab);
                }
            }

            bootstrap.trafficManager.profile = profile;
            bootstrap.trafficManager.worldStreamer = bootstrap.worldStreamer;
            bootstrap.trafficManager.playerTransform = bootstrap.playerController != null
                ? bootstrap.playerController.transform : null;
            bootstrap.trafficManager.skyController = bootstrap.skyController;

            bootstrap.pedestrianManager.profile = profile;
            bootstrap.pedestrianManager.playerTransform = bootstrap.playerController != null
                ? bootstrap.playerController.transform : null;
            bootstrap.pedestrianManager.skyController = bootstrap.skyController;

            bootstrap.audioManager.engineSource = EnsureAudioSource(bootstrap.transform, "EngineAudio", true);
            bootstrap.audioManager.sfxSource = EnsureAudioSource(bootstrap.transform, "SfxAudio", false);
            bootstrap.audioManager.radioSource = EnsureAudioSource(bootstrap.transform, "RadioAudio", true);
            bootstrap.audioManager.cityAmbienceSource = EnsureAudioSource(bootstrap.transform, "CityAmbienceAudio", true);
            bootstrap.audioManager.engineSource.spatialBlend = 0f;
            bootstrap.audioManager.sfxSource.spatialBlend = 0f;
            bootstrap.audioManager.radioSource.spatialBlend = 0f;
            bootstrap.audioManager.cityAmbienceSource.spatialBlend = 0f;

            // Persist the two composition-root references explicitly through Unity serialization.
            var serializedBootstrap = new SerializedObject(bootstrap);
            serializedBootstrap.Update();
            SerializedProperty trafficManagerProperty = serializedBootstrap.FindProperty("trafficManager");
            SerializedProperty pedestrianManagerProperty = serializedBootstrap.FindProperty("pedestrianManager");
            if (trafficManagerProperty == null || pedestrianManagerProperty == null)
                throw new InvalidOperationException(
                    "GameBootstrap does not expose the trafficManager and pedestrianManager serialized fields.");
            trafficManagerProperty.objectReferenceValue = bootstrap.trafficManager;
            pedestrianManagerProperty.objectReferenceValue = bootstrap.pedestrianManager;
            serializedBootstrap.ApplyModifiedPropertiesWithoutUndo();

            EditorUtility.SetDirty(profile);
            EditorUtility.SetDirty(bootstrap);
            EditorUtility.SetDirty(bootstrap.trafficManager);
            EditorUtility.SetDirty(bootstrap.pedestrianManager);
            EditorUtility.SetDirty(bootstrap.skyController);
            EditorUtility.SetDirty(bootstrap.audioManager);
            EditorUtility.SetDirty(bootstrap.navMeshStreamer);
            PrefabUtility.RecordPrefabInstancePropertyModifications(bootstrap);
            EditorSceneManager.MarkSceneDirty(bootstrap.gameObject.scene);
            AssetDatabase.SaveAssets();
            bool sceneSaved = EditorSceneManager.SaveScene(bootstrap.gameObject.scene);

            bool managerReferencesValid =
                bootstrap.trafficManager != null &&
                bootstrap.pedestrianManager != null &&
                bootstrap.GetComponent<TrafficManager>() == bootstrap.trafficManager &&
                bootstrap.GetComponent<PedestrianManager>() == bootstrap.pedestrianManager;
            if (!sceneSaved || !managerReferencesValid)
            {
                Debug.LogError("[KarachiSetup] City-life setup could not verify persistent manager references. " +
                    "Scene saved: " + sceneSaved + "; manager references valid: " + managerReferencesValid + ".",
                    bootstrap);
                return;
            }

            Selection.activeGameObject = bootstrap.gameObject;
            Debug.Log("[KarachiSetup] City-life profile, traffic/pedestrian managers, day/night sky and audio source routing are configured and manager references are verified in Karachi_Main. Assign original traffic/pedestrian prefabs and audio clips before expecting ambient agents or sound.");
        }

        private static AudioSource EnsureAudioSource(Transform parent, string childName, bool loop)
        {
            Transform child = parent.Find(childName);
            GameObject target;
            if (child == null)
            {
                target = new GameObject(childName);
                Undo.RegisterCreatedObjectUndo(target, "Create Karachi Audio Source");
                target.transform.SetParent(parent, false);
            }
            else
            {
                target = child.gameObject;
            }

            AudioSource source = target.GetComponent<AudioSource>();
            if (source == null) source = Undo.AddComponent<AudioSource>(target);
            source.playOnAwake = false;
            source.loop = loop;
            source.spatialBlend = 0f;
            return source;
        }

        [MenuItem("Tools/Karachi/Stage 4/Generate Mobile Touch Controls")]
        public static void GenerateMobileTouchControls()
        {
            const string scenePath = "Assets/Scenes/Karachi_Main.unity";
            if (!EditorSceneManager.SaveCurrentModifiedScenesIfUserWantsTo())
                return;

            EditorSceneManager.OpenScene(scenePath, OpenSceneMode.Single);
            PlayerController player = UnityEngine.Object.FindAnyObjectByType<PlayerController>();
            if (player == null)
            {
                Debug.LogError("[KarachiSetup] PlayerController was not found in the main scene. No touch UI was generated.");
                return;
            }

            GameObject previous = GameObject.Find("KarachiMobileControlsCanvas");
            Transform pauseButtonToPreserve = previous != null
                ? previous.transform.Find("KarachiPauseButton")
                : null;
            if (pauseButtonToPreserve != null)
                Undo.SetTransformParent(pauseButtonToPreserve, null, "Preserve Karachi Pause Button");
            if (previous != null)
                Undo.DestroyObjectImmediate(previous);

            EnsureMobileEventSystem();

            var canvasObject = new GameObject(
                "KarachiMobileControlsCanvas",
                typeof(RectTransform), typeof(Canvas), typeof(CanvasScaler), typeof(GraphicRaycaster));
            Undo.RegisterCreatedObjectUndo(canvasObject, "Generate Karachi Mobile Touch Controls");

            Canvas canvas = canvasObject.GetComponent<Canvas>();
            canvas.renderMode = RenderMode.ScreenSpaceOverlay;
            canvas.sortingOrder = 100;
            CanvasScaler scaler = canvasObject.GetComponent<CanvasScaler>();
            scaler.uiScaleMode = CanvasScaler.ScaleMode.ScaleWithScreenSize;
            scaler.referenceResolution = new Vector2(1920f, 1080f);
            scaler.screenMatchMode = CanvasScaler.ScreenMatchMode.MatchWidthOrHeight;
            scaler.matchWidthOrHeight = 0.5f;

            // If the HUD was generated first, move its pause button above the touch look surface.
            GameObject runtimeCanvasObject = GameObject.Find("KarachiRuntimeCanvas");
            Transform existingPauseButton = pauseButtonToPreserve;
            if (existingPauseButton == null && runtimeCanvasObject != null)
                existingPauseButton = runtimeCanvasObject.transform.Find("KarachiPauseButton");
            if (existingPauseButton != null)
                Undo.SetTransformParent(existingPauseButton, canvasObject.transform, "Attach Karachi Pause Button");

            MobileTouchControls controls = canvasObject.AddComponent<MobileTouchControls>();
            controls.player = player;
            controls.onFootControlsRoot = CreateTouchGroup(canvasObject.transform, "OnFootControls");
            controls.vehicleControlsRoot = CreateTouchGroup(canvasObject.transform, "DrivingControls");
            controls.boatControlsRoot = CreateTouchGroup(canvasObject.transform, "BoatControls");

            CreateLookArea(controls.onFootControlsRoot.transform);
            CreateLookArea(controls.vehicleControlsRoot.transform);
            CreateLookArea(controls.boatControlsRoot.transform);

            CreateJoystick(controls.onFootControlsRoot.transform, controls);
            CreateJoystick(controls.vehicleControlsRoot.transform, controls);
            CreateJoystick(controls.boatControlsRoot.transform, controls);

            CreateTouchButton(controls.onFootControlsRoot.transform, controls, "Jump", "JUMP",
                MobileControlAction.Jump, new Vector2(0.86f, 0.25f), new Vector2(118f, 118f));
            CreateTouchButton(controls.onFootControlsRoot.transform, controls, "Sprint", "RUN",
                MobileControlAction.Sprint, new Vector2(0.69f, 0.14f), new Vector2(104f, 104f));
            CreateTouchButton(controls.onFootControlsRoot.transform, controls, "Interact", "ENTER",
                MobileControlAction.Interact, new Vector2(0.91f, 0.48f), new Vector2(104f, 104f));

            CreateTouchButton(controls.vehicleControlsRoot.transform, controls, "Throttle", "GAS",
                MobileControlAction.Throttle, new Vector2(0.91f, 0.15f), new Vector2(124f, 124f));
            CreateTouchButton(controls.vehicleControlsRoot.transform, controls, "Brake", "BRAKE",
                MobileControlAction.Brake, new Vector2(0.73f, 0.15f), new Vector2(112f, 112f));
            CreateTouchButton(controls.vehicleControlsRoot.transform, controls, "Handbrake", "HANDBRAKE",
                MobileControlAction.Handbrake, new Vector2(0.84f, 0.34f), new Vector2(104f, 104f));
            CreateTouchButton(controls.vehicleControlsRoot.transform, controls, "Boost", "BOOST",
                MobileControlAction.Boost, new Vector2(0.67f, 0.34f), new Vector2(96f, 96f));
            CreateTouchButton(controls.vehicleControlsRoot.transform, controls, "Horn", "HORN",
                MobileControlAction.Horn, new Vector2(0.96f, 0.50f), new Vector2(88f, 88f));
            CreateTouchButton(controls.vehicleControlsRoot.transform, controls, "Interact", "EXIT",
                MobileControlAction.Interact, new Vector2(0.84f, 0.56f), new Vector2(100f, 100f));

            CreateTouchButton(controls.boatControlsRoot.transform, controls, "Throttle", "THRUST",
                MobileControlAction.Throttle, new Vector2(0.91f, 0.15f), new Vector2(124f, 124f));
            CreateTouchButton(controls.boatControlsRoot.transform, controls, "Brake", "REVERSE",
                MobileControlAction.Brake, new Vector2(0.73f, 0.15f), new Vector2(112f, 112f));
            CreateTouchButton(controls.boatControlsRoot.transform, controls, "Horn", "HORN",
                MobileControlAction.Horn, new Vector2(0.95f, 0.43f), new Vector2(88f, 88f));
            CreateTouchButton(controls.boatControlsRoot.transform, controls, "Interact", "EXIT",
                MobileControlAction.Interact, new Vector2(0.84f, 0.56f), new Vector2(100f, 100f));

            controls.onFootControlsRoot.SetActive(false);
            controls.vehicleControlsRoot.SetActive(false);
            controls.boatControlsRoot.SetActive(false);
            EditorSceneManager.MarkSceneDirty(canvasObject.scene);
            EditorSceneManager.SaveScene(canvasObject.scene);
            Selection.activeGameObject = canvasObject;
            Debug.Log("[KarachiSetup] Mobile touch controls generated. They are enabled automatically on mobile platforms; desktop UI remains hidden.");
        }

        private static void EnsureMobileEventSystem()
        {
            EventSystem eventSystem = UnityEngine.Object.FindAnyObjectByType<EventSystem>();
            if (eventSystem == null)
            {
                GameObject eventObject = new GameObject("KarachiMobileEventSystem",
                    typeof(EventSystem), typeof(InputSystemUIInputModule));
                Undo.RegisterCreatedObjectUndo(eventObject, "Create Karachi Mobile Event System");
                return;
            }

            StandaloneInputModule legacyModule = eventSystem.GetComponent<StandaloneInputModule>();
            if (legacyModule != null)
                Undo.DestroyObjectImmediate(legacyModule);

            if (eventSystem.GetComponent<InputSystemUIInputModule>() == null)
                Undo.AddComponent<InputSystemUIInputModule>(eventSystem.gameObject);
        }

        private static GameObject CreateTouchGroup(Transform parent, string name)
        {
            GameObject group = new GameObject(name, typeof(RectTransform));
            group.transform.SetParent(parent, false);
            RectTransform rect = group.GetComponent<RectTransform>();
            rect.anchorMin = Vector2.zero;
            rect.anchorMax = Vector2.one;
            rect.offsetMin = Vector2.zero;
            rect.offsetMax = Vector2.zero;
            group.AddComponent<MobileSafeAreaFitter>();
            return group;
        }

        private static void CreateLookArea(Transform parent)
        {
            GameObject area = new GameObject("CameraLookArea", typeof(RectTransform), typeof(Image));
            area.transform.SetParent(parent, false);
            RectTransform rect = area.GetComponent<RectTransform>();
            rect.anchorMin = new Vector2(0.38f, 0f);
            rect.anchorMax = Vector2.one;
            rect.offsetMin = Vector2.zero;
            rect.offsetMax = Vector2.zero;
            Image image = area.GetComponent<Image>();
            image.color = new Color(1f, 1f, 1f, 0.001f);
            image.raycastTarget = true;
            area.AddComponent<MobileCameraLookArea>();
        }

        private static void CreateJoystick(Transform parent, MobileTouchControls controls)
        {
            GameObject stick = new GameObject("MovementJoystick",
                typeof(RectTransform), typeof(Image), typeof(MobileVirtualJoystick));
            stick.transform.SetParent(parent, false);
            RectTransform rect = stick.GetComponent<RectTransform>();
            rect.anchorMin = new Vector2(0.16f, 0.20f);
            rect.anchorMax = rect.anchorMin;
            rect.pivot = new Vector2(0.5f, 0.5f);
            rect.anchoredPosition = Vector2.zero;
            rect.sizeDelta = new Vector2(230f, 230f);
            Image background = stick.GetComponent<Image>();
            background.color = new Color(0.08f, 0.10f, 0.13f, 0.42f);
            background.raycastTarget = true;

            GameObject handle = new GameObject("StickHandle", typeof(RectTransform), typeof(Image));
            handle.transform.SetParent(stick.transform, false);
            RectTransform handleRect = handle.GetComponent<RectTransform>();
            handleRect.anchorMin = new Vector2(0.5f, 0.5f);
            handleRect.anchorMax = handleRect.anchorMin;
            handleRect.pivot = new Vector2(0.5f, 0.5f);
            handleRect.sizeDelta = new Vector2(96f, 96f);
            handle.GetComponent<Image>().color = new Color(1f, 0.46f, 0.13f, 0.78f);

            MobileVirtualJoystick joystick = stick.GetComponent<MobileVirtualJoystick>();
            joystick.controls = controls;
            joystick.handle = handleRect;
        }

        private static void CreateTouchButton(
            Transform parent, MobileTouchControls controls, string name, string label,
            MobileControlAction action, Vector2 anchor, Vector2 size)
        {
            GameObject button = new GameObject(name,
                typeof(RectTransform), typeof(Image), typeof(MobileHoldButton));
            button.transform.SetParent(parent, false);
            RectTransform rect = button.GetComponent<RectTransform>();
            rect.anchorMin = anchor;
            rect.anchorMax = anchor;
            rect.pivot = new Vector2(0.5f, 0.5f);
            rect.anchoredPosition = Vector2.zero;
            rect.sizeDelta = size;

            Image image = button.GetComponent<Image>();
            image.color = new Color(0.08f, 0.10f, 0.13f, 0.72f);
            image.raycastTarget = true;

            MobileHoldButton hold = button.GetComponent<MobileHoldButton>();
            hold.controls = controls;
            hold.action = action;

            GameObject textObject = new GameObject("Label", typeof(RectTransform), typeof(Text));
            textObject.transform.SetParent(button.transform, false);
            RectTransform textRect = textObject.GetComponent<RectTransform>();
            textRect.anchorMin = Vector2.zero;
            textRect.anchorMax = Vector2.one;
            textRect.offsetMin = new Vector2(5f, 5f);
            textRect.offsetMax = new Vector2(-5f, -5f);
            Text text = textObject.GetComponent<Text>();
            text.text = label;
            text.alignment = TextAnchor.MiddleCenter;
            text.fontSize = 20;
            text.font = Resources.GetBuiltinResource<Font>("LegacyRuntime.ttf");
            text.color = Color.white;
            text.raycastTarget = false;
        }

        [MenuItem("Tools/Karachi/Stage 4/Generate and Assign Player Movement Profile")]
        public static void GenerateAndAssignPlayerMovementProfile()
        {
            const string folder = "Assets/Karachi/ScriptableObjects/Player";
            const string assetPath = folder + "/KarachiPlayerMovementProfile.asset";
            const string scenePath = "Assets/Scenes/Karachi_Main.unity";

            if (!EditorSceneManager.SaveCurrentModifiedScenesIfUserWantsTo())
                return;

            if (!AssetDatabase.IsValidFolder("Assets/Karachi/ScriptableObjects"))
                AssetDatabase.CreateFolder("Assets/Karachi", "ScriptableObjects");
            if (!AssetDatabase.IsValidFolder(folder))
                AssetDatabase.CreateFolder("Assets/Karachi/ScriptableObjects", "Player");

            PlayerMovementProfileSO profile =
                AssetDatabase.LoadAssetAtPath<PlayerMovementProfileSO>(assetPath);
            if (profile == null)
            {
                profile = ScriptableObject.CreateInstance<PlayerMovementProfileSO>();
                AssetDatabase.CreateAsset(profile, assetPath);
            }

            EditorSceneManager.OpenScene(scenePath, OpenSceneMode.Single);
            PlayerController player = UnityEngine.Object.FindAnyObjectByType<PlayerController>();
            if (player == null)
            {
                Debug.LogError("[KarachiSetup] No PlayerController was found in " + scenePath +
                    ". The profile asset was created but not assigned.");
                Selection.activeObject = profile;
                return;
            }

            Undo.RecordObject(player, "Assign Karachi Player Movement Profile");
            player.movementProfile = profile;
            EditorUtility.SetDirty(player);
            EditorSceneManager.MarkSceneDirty(player.gameObject.scene);
            EditorSceneManager.SaveScene(player.gameObject.scene);
            AssetDatabase.SaveAssets();
            Selection.activeObject = profile;
            EditorGUIUtility.PingObject(profile);
            Debug.Log("[KarachiSetup] Player movement profile generated and assigned to the main-scene player.");
        }

        [MenuItem("Tools/Karachi/Stage 1/Finalize Legacy Content Cleanup")]
        public static void FinalizeLegacyContentCleanup()
        {
            const string databasePath = "Assets/Karachi/ScriptableObjects/KarachiCityDatabase.asset";
            const string legacyMissionsFolder = "Assets/Karachi/ScriptableObjects/Missions";

            if (!EditorUtility.DisplayDialog(
                    "Finalize Stage 1 Content Cleanup",
                    "This reserializes the city database using the current mission-free schema and removes any remaining legacy Mission ScriptableObject assets. Continue?",
                    "Finalize Cleanup",
                    "Cancel"))
            {
                return;
            }

            CityDatabaseSO database = AssetDatabase.LoadAssetAtPath<CityDatabaseSO>(databasePath);
            if (database == null)
            {
                Debug.LogError($"[KarachiSetup] Could not load the city database at {databasePath}. No assets were deleted.");
                return;
            }

            EditorUtility.SetDirty(database);
            AssetDatabase.SaveAssets();
            AssetDatabase.ForceReserializeAssets(new[] { databasePath });

            bool removedMissionFolder = false;
            if (AssetDatabase.IsValidFolder(legacyMissionsFolder))
            {
                removedMissionFolder = AssetDatabase.DeleteAsset(legacyMissionsFolder);
                if (!removedMissionFolder)
                {
                    Debug.LogError($"[KarachiSetup] Failed to remove legacy folder: {legacyMissionsFolder}");
                }
            }

            AssetDatabase.SaveAssets();
            AssetDatabase.Refresh(ImportAssetOptions.ForceSynchronousImport);

            Debug.Log(
                "[KarachiSetup] Stage 1 content cleanup finished. City database was reserialized without legacy mission/reward fields. " +
                $"Legacy mission folder removed: {removedMissionFolder || !AssetDatabase.IsValidFolder(legacyMissionsFolder)}.");
        }
    }



    /// <summary>
    /// Packages a compact roads-only OSM dataset into StreamingAssets before Windows/Android
    /// builds. The full source JSON remains editor-only and is never read from Application.dataPath
    /// by the runtime traffic graph on mobile.
    /// </summary>
    public sealed class KarachiOsmRoadDataBuildProcessor : IPreprocessBuildWithReport
    {
        private const string RuntimeFolder = "Assets/StreamingAssets/KarachiRoads";

        public int callbackOrder => 0;

        public void OnPreprocessBuild(BuildReport report)
        {
            string sourceRoot = GeoJsonLoader.DefaultOsmRoot;
            string manifestPath = Path.Combine(sourceRoot, "manifest.json");
            if (!File.Exists(manifestPath))
                throw new BuildFailedException("Karachi OSM build data is missing: " + manifestPath);

            OsmManifest manifest = GeoJsonLoader.LoadManifest(sourceRoot);
            if (manifest == null || manifest.sectors == null || manifest.sectors.Count == 0)
                throw new BuildFailedException("Karachi OSM manifest contains no sector entries.");

            Directory.CreateDirectory(RuntimeFolder);
            string sectorsOutput = Path.Combine(RuntimeFolder, "sectors");
            Directory.CreateDirectory(sectorsOutput);

            foreach (string oldFile in Directory.GetFiles(sectorsOutput, "*.json"))
            {
                File.Delete(oldFile);
                if (File.Exists(oldFile + ".meta"))
                    File.Delete(oldFile + ".meta");
            }

            File.Copy(manifestPath, Path.Combine(RuntimeFolder, "manifest.json"), true);
            int written = 0;
            int roadRecords = 0;

            for (int i = 0; i < manifest.sectors.Count; i++)
            {
                OsmManifestSectorEntry entry = manifest.sectors[i];
                if (entry == null)
                    throw new BuildFailedException("Karachi OSM manifest contains a null sector entry at index " + i + ".");

                string sourcePath = Path.Combine(sourceRoot, "sectors", entry.sx + "_" + entry.sz + ".json");
                if (!File.Exists(sourcePath))
                    throw new BuildFailedException("Karachi OSM sector file is missing: " + sourcePath);

                OsmSectorFile sector = JsonUtility.FromJson<OsmSectorFile>(File.ReadAllText(sourcePath));
                if (sector == null || sector.roads == null)
                    throw new BuildFailedException("Karachi OSM sector roads could not be parsed: " + sourcePath);

                var roadData = new OsmRoadSectorData { roads = sector.roads };
                string outputPath = Path.Combine(sectorsOutput, entry.sx + "_" + entry.sz + ".json");
                File.WriteAllText(outputPath, JsonUtility.ToJson(roadData));
                roadRecords += roadData.roads.Count;
                written++;
            }

            AssetDatabase.Refresh(ImportAssetOptions.ForceSynchronousImport);
            Debug.Log("[Karachi OSM Build Data] Packaged manifest plus " + written +
                " road-only sector files (" + roadRecords + " road fragments) into StreamingAssets/KarachiRoads.");
        }
    }

    /// <summary>
    /// Automatically applies ASTC 6x6/5x5 compression on Android and BC7 on Windows for Karachi PBR textures.
    /// </summary>
    public sealed class KarachiTextureImportPostprocessor : AssetPostprocessor
    {
        private void OnPreprocessTexture()
        {
            if (!assetPath.StartsWith("Assets/Karachi/Textures/")) return;
            var importer = (TextureImporter)assetImporter;
            importer.anisoLevel = 4;
            importer.mipmapEnabled = true;

            bool isNormal = assetPath.ToLowerInvariant().Contains("normal");
            importer.textureType = isNormal ? TextureImporterType.NormalMap : TextureImporterType.Default;

            var android = importer.GetPlatformTextureSettings("Android");
            android.overridden = true;
            android.maxTextureSize = isNormal ? 1024 : 1024;
            android.format = isNormal ? TextureImporterFormat.ASTC_5x5 : TextureImporterFormat.ASTC_6x6;
            importer.SetPlatformTextureSettings(android);

            var win = importer.GetPlatformTextureSettings("Standalone");
            win.overridden = true;
            win.maxTextureSize = 2048;
            win.format = isNormal ? TextureImporterFormat.BC5 : TextureImporterFormat.BC7;
            importer.SetPlatformTextureSettings(win);
        }
    }
}
