using UnityEngine;

namespace Karachi.Core
{
    public struct DistrictSeed
    {
        public DistrictId id;
        public string name;
        public string urdu;
        public double lat;
        public double lng;
        public float headingRad;
        public Vector2 minOffset;
        public Vector2 maxOffset;
        public string description;
    }

    public struct MissionSeed
    {
        public string id;
        public string title;
        public MissionCategory category;
        public DistrictId district;
        public int reward;
        public float timeLimit;
        public VehicleId recommendedVehicle;
        public string description;
        public MissionCheckpointDef[] checkpoints;
    }

    /// <summary>
    /// Exact Greater Karachi city seed data ported from cityConfig.ts, geoCoords.ts, and missions.ts.
    /// Used by KarachiAssetGeneratorMenu to materialize ScriptableObjects and by runtime fallbacks.
    /// </summary>
    public static class KarachiCityDataDefaults
    {
        private static MissionCheckpointDef Cp(double lat, double lng, string label, float radius = 10f) =>
            new MissionCheckpointDef
            {
                lat = lat,
                lng = lng,
                unityPosition = GeoProjection.Wgs84ToUnity(lat, lng),
                label = label,
                radius = radius
            };

        private static KarachiNeighborhoodDef Nb(
            string id, string name, string urdu, KarachiZoneGroup group,
            double lat, double lng, float density, float avgH, float maxH, string style) =>
            new KarachiNeighborhoodDef
            {
                id = id,
                name = name,
                urdu = urdu,
                group = group,
                lat = lat,
                lng = lng,
                unityPosition = GeoProjection.Wgs84ToUnity(lat, lng),
                buildingDensity = density,
                avgHeight = avgH,
                maxHeight = maxH,
                style = style
            };

        public static DistrictSeed[] GetDistrictSeeds() => new[]
        {
            new DistrictSeed { id = DistrictId.Saddar, name = "Saddar · Empress Market", urdu = "صدر ایمپریس مارکیٹ", lat = 24.8615, lng = 67.0289, headingRad = GeoProjection.HeadingFromThree(0f), minOffset = new Vector2(-160, -160), maxOffset = new Vector2(160, 160), description = "Historic colonial heart of Karachi at the intersection of Preedy Street and M.A. Jinnah Road." },
            new DistrictSeed { id = DistrictId.Mazar, name = "Mazar-e-Quaid", urdu = "مزار قائد", lat = 24.8726, lng = 67.0398, headingRad = GeoProjection.HeadingFromThree(0.4f), minOffset = new Vector2(-180, -180), maxOffset = new Vector2(180, 180), description = "White marble mausoleum facing Numaish Chowrangi along M.A. Jinnah Road." },
            new DistrictSeed { id = DistrictId.Shahrah, name = "Shahrah-e-Faisal", urdu = "شاہراہ فیصل", lat = 24.8614, lng = 67.0630, headingRad = GeoProjection.HeadingFromThree(Mathf.PI * 0.42f), minOffset = new Vector2(-420, -220), maxOffset = new Vector2(800, 220), description = "Karachi's premier expressway linking Metropole, Nursery, Karsaz, and Drigh Road." },
            new DistrictSeed { id = DistrictId.BurnsRoad, name = "Burns Road", urdu = "برنس روڈ", lat = 24.8578, lng = 67.0185, headingRad = GeoProjection.HeadingFromThree(-Mathf.PI * 0.3f), minOffset = new Vector2(-160, -140), maxOffset = new Vector2(140, 140), description = "Karachi's iconic food street running past Fresco Chowk toward Arts Council." },
            new DistrictSeed { id = DistrictId.Lyari, name = "Lyari", urdu = "لیاری", lat = 24.8726, lng = 66.9956, headingRad = GeoProjection.HeadingFromThree(0f), minOffset = new Vector2(-320, -220), maxOffset = new Vector2(260, 320), description = "Historic dense neighborhoods along the Lyari Expressway corridor." },
            new DistrictSeed { id = DistrictId.Port, name = "Karachi Port", urdu = "کراچی بندرگاہ", lat = 24.8390, lng = 66.9945, headingRad = GeoProjection.HeadingFromThree(Mathf.PI * 0.9f), minOffset = new Vector2(-420, -420), maxOffset = new Vector2(260, 240), description = "Native Jetty, Mai Kolachi Bypass, and Keamari harbor gateway." },
            new DistrictSeed { id = DistrictId.Clifton, name = "Clifton & Sea View", urdu = "کلفٹن سی ویو", lat = 24.7942, lng = 67.0372, headingRad = GeoProjection.HeadingFromThree(Mathf.PI * 0.45f), minOffset = new Vector2(-480, -220), maxOffset = new Vector2(900, 420), description = "Coastal Abdul Sattar Edhi Avenue stretching along the curved Arabian Sea shoreline." }
        };

        public static KarachiNeighborhoodDef[] GetNeighborhoods() => new[]
        {
            // Historic
            Nb("saddar", "Saddar", "صدر", KarachiZoneGroup.Historic, 24.8607, 67.0280, 0.90f, 14f, 26f, "colonial"),
            Nb("empress_market", "Empress Market", "ایمپریس مارکیٹ", KarachiZoneGroup.Historic, 24.8615, 67.0289, 0.85f, 13f, 22f, "colonial"),
            Nb("burns_road", "Burns Road", "برنس روڈ", KarachiZoneGroup.Historic, 24.8576, 67.0185, 0.94f, 12f, 22f, "colonial"),
            Nb("ma_jinnah", "MA Jinnah Road", "ایم اے جناح روڈ", KarachiZoneGroup.Historic, 24.8622, 67.0155, 0.88f, 16f, 32f, "commercial"),
            Nb("ii_chundrigar", "I.I. Chundrigar Rd", "آئی آئی چندریگر روڈ", KarachiZoneGroup.Historic, 24.8495, 67.0075, 0.86f, 28f, 62f, "commercial"),
            Nb("kharadar", "Kharadar", "کھارادر", KarachiZoneGroup.Historic, 24.8535, 67.0012, 0.95f, 11f, 18f, "colonial"),
            Nb("mithadar", "Mithadar", "میٹھادر", KarachiZoneGroup.Historic, 24.8562, 67.0044, 0.95f, 11f, 18f, "colonial"),
            Nb("lyari", "Lyari", "لیاری", KarachiZoneGroup.Historic, 24.8726, 66.9956, 0.92f, 12f, 20f, "dense_residential"),
            Nb("karachi_port", "Karachi Port", "کراچی بندرگاہ", KarachiZoneGroup.Historic, 24.8380, 66.9890, 0.42f, 9f, 16f, "industrial"),
            Nb("keamari", "Keamari", "کیماڑی", KarachiZoneGroup.Historic, 24.8190, 66.9785, 0.56f, 10f, 18f, "industrial"),
            // Central
            Nb("mazar_e_quaid", "Mazar-e-Quaid", "مزار قائد", KarachiZoneGroup.Central, 24.8754, 67.0409, 0.30f, 10f, 20f, "civic"),
            Nb("bahadurabad", "Bahadurabad", "بہادرآباد", KarachiZoneGroup.Central, 24.8821, 67.0680, 0.85f, 15f, 30f, "commercial"),
            Nb("pechs", "PECHS", "پی ای سی ایچ ایس", KarachiZoneGroup.Central, 24.8712, 67.0585, 0.78f, 15f, 32f, "commercial"),
            Nb("tariq_road", "Tariq Road", "طارق روڈ", KarachiZoneGroup.Central, 24.8705, 67.0595, 0.90f, 16f, 34f, "commercial"),
            Nb("shahrah_faisal", "Shahrah-e-Faisal", "شاہراہ فیصل", KarachiZoneGroup.Central, 24.8645, 67.0720, 0.72f, 26f, 56f, "commercial"),
            Nb("gulshan", "Gulshan-e-Iqbal", "گلشن اقبال", KarachiZoneGroup.Central, 24.9207, 67.0982, 0.82f, 14f, 28f, "dense_residential"),
            Nb("jauhar", "Gulistan-e-Jauhar", "گلستان جوہر", KarachiZoneGroup.Central, 24.9182, 67.1310, 0.76f, 15f, 30f, "dense_residential"),
            // Northern
            Nb("nazimabad", "Nazimabad", "ناظم آباد", KarachiZoneGroup.Northern, 24.9112, 67.0315, 0.88f, 12f, 22f, "dense_residential"),
            Nb("north_nazimabad", "North Nazimabad", "نارتھ ناظم آباد", KarachiZoneGroup.Northern, 24.9388, 67.0435, 0.84f, 13f, 26f, "dense_residential"),
            Nb("liaquatabad", "Liaquatabad", "لیاقت آباد", KarachiZoneGroup.Northern, 24.9041, 67.0491, 0.90f, 11f, 20f, "dense_residential"),
            Nb("north_karachi", "North Karachi", "نارتھ کراچی", KarachiZoneGroup.Northern, 24.9785, 67.0650, 0.70f, 11f, 20f, "dense_residential"),
            Nb("surjani", "Surjani Town", "سرجانی ٹاؤن", KarachiZoneGroup.Northern, 25.0210, 67.0615, 0.55f, 9f, 15f, "dense_residential"),
            // Eastern & Southern
            Nb("malir", "Malir", "ملیر", KarachiZoneGroup.EasternSouthern, 24.8925, 67.1965, 0.58f, 10f, 18f, "dense_residential"),
            Nb("landhi", "Landhi", "لانڈھی", KarachiZoneGroup.EasternSouthern, 24.8435, 67.1930, 0.52f, 10f, 18f, "industrial"),
            Nb("korangi", "Korangi", "کورنگی", KarachiZoneGroup.EasternSouthern, 24.8322, 67.1295, 0.60f, 11f, 20f, "industrial"),
            Nb("dha", "DHA", "ڈی ایچ اے", KarachiZoneGroup.EasternSouthern, 24.8058, 67.0612, 0.62f, 14f, 36f, "coastal"),
            Nb("clifton", "Clifton", "کلفٹن", KarachiZoneGroup.EasternSouthern, 24.8138, 67.0299, 0.68f, 20f, 50f, "coastal"),
            Nb("sea_view", "Sea View", "سی ویو", KarachiZoneGroup.EasternSouthern, 24.7945, 67.0372, 0.34f, 12f, 26f, "coastal"),
            Nb("manora", "Manora Island", "منوڑہ جزیرہ", KarachiZoneGroup.EasternSouthern, 24.7980, 66.9735, 0.30f, 9f, 16f, "coastal"),
            Nb("port_qasim", "Port Qasim", "پورٹ قاسم", KarachiZoneGroup.EasternSouthern, 24.7810, 67.2740, 0.36f, 11f, 22f, "industrial")
        };

        public static NpcContactDef[] GetNpcContacts() => new[]
        {
            new NpcContactDef
            {
                id = "npc_chaiwala",
                name = "Ustad Rasheed",
                role = "Chaiwala · Empress Market",
                district = DistrictId.Saddar,
                lat = 24.8613, lng = 67.0285,
                unityPosition = GeoProjection.Wgs84ToUnity(24.8613, 67.0285),
                headingRad = GeoProjection.HeadingFromThree(-Mathf.PI * 0.5f),
                shirtColor = new Color(0.95f, 0.93f, 0.88f),
                lines = new[] {
                    "Assalam-o-Alaikum bhai! Real Karachi streets are wide open now — grab the Mehran and head down Preedy Street.",
                    "Burns Road food deliveries pay fast rupees if you know the turns."
                },
                missionId = "story_chai_run"
            },
            new NpcContactDef
            {
                id = "npc_mechanic",
                name = "Bilal Mechanic",
                role = "Auto Specialist · Burns Road",
                district = DistrictId.BurnsRoad,
                lat = 24.8576, lng = 67.0188,
                unityPosition = GeoProjection.Wgs84ToUnity(24.8576, 67.0188),
                headingRad = GeoProjection.HeadingFromThree(Mathf.PI * 0.4f),
                shirtColor = new Color(0.15f, 0.37f, 0.52f),
                lines = new[] {
                    "Need a Honda Civic or W-11 Mini Bus? Check the Garage once you save enough PKR.",
                    "Teen Talwar down Clifton Road is a smooth cruise right now."
                },
                missionId = "delivery_burns_food"
            },
            new NpcContactDef
            {
                id = "npc_courier",
                name = "Tariq Bhai",
                role = "Dispatcher · Shahrah-e-Faisal",
                district = DistrictId.Shahrah,
                lat = 24.8616, lng = 67.0628,
                unityPosition = GeoProjection.Wgs84ToUnity(24.8616, 67.0628),
                headingRad = GeoProjection.HeadingFromThree(-Mathf.PI * 0.5f),
                shirtColor = new Color(0.78f, 0.29f, 0.19f),
                lines = new[] {
                    "Shahrah-e-Faisal stretches straight out toward Karsaz and Drigh Road!",
                    "Try our expressway sprint challenge for a Rs. 5,500 bonus."
                },
                missionId = "challenge_shahrah_sprint"
            },
            new NpcContactDef
            {
                id = "npc_dock",
                name = "Captain Javed",
                role = "Harbor Master · Karachi Port",
                district = DistrictId.Port,
                lat = 24.8392, lng = 66.9949,
                unityPosition = GeoProjection.Wgs84ToUnity(24.8392, 66.9949),
                headingRad = GeoProjection.HeadingFromThree(Mathf.PI * 0.5f),
                shirtColor = new Color(0.11f, 0.37f, 0.29f),
                lines = new[] {
                    "Cargo just cleared Native Jetty. Take it across Mai Kolachi toward Clifton and Shahrah-e-Faisal."
                },
                missionId = "delivery_port_cargo"
            }
        };

        public static CashPickupDef[] GetCashPickups() => new[]
        {
            new CashPickupDef { id = "pk_1", lat = 24.8632, lng = 67.0294, unityPosition = GeoProjection.Wgs84ToUnity(24.8632, 67.0294, 0.8f), amount = 750 },
            new CashPickupDef { id = "pk_2", lat = 24.8548, lng = 67.0274, unityPosition = GeoProjection.Wgs84ToUnity(24.8548, 67.0274, 0.8f), amount = 750 },
            new CashPickupDef { id = "pk_3", lat = 24.8554, lng = 67.0196, unityPosition = GeoProjection.Wgs84ToUnity(24.8554, 67.0196, 0.8f), amount = 1000 },
            new CashPickupDef { id = "pk_4", lat = 24.8726, lng = 67.0398, unityPosition = GeoProjection.Wgs84ToUnity(24.8726, 67.0398, 0.8f), amount = 1500 },
            new CashPickupDef { id = "pk_5", lat = 24.8655, lng = 67.0752, unityPosition = GeoProjection.Wgs84ToUnity(24.8655, 67.0752, 0.8f), amount = 1250 },
            new CashPickupDef { id = "pk_6", lat = 24.8286, lng = 67.0334, unityPosition = GeoProjection.Wgs84ToUnity(24.8286, 67.0334, 0.8f), amount = 1200 },
            new CashPickupDef { id = "pk_7", lat = 24.7942, lng = 67.0372, unityPosition = GeoProjection.Wgs84ToUnity(24.7942, 67.0372, 0.8f), amount = 1500 },
            new CashPickupDef { id = "pk_8", lat = 24.8300, lng = 66.9862, unityPosition = GeoProjection.Wgs84ToUnity(24.8300, 66.9862, 0.8f), amount = 1500 },
            new CashPickupDef { id = "pk_9", lat = 24.8726, lng = 66.9956, unityPosition = GeoProjection.Wgs84ToUnity(24.8726, 66.9956, 0.8f), amount = 1000 },
            new CashPickupDef { id = "pk_10", lat = 24.8495, lng = 66.9971, unityPosition = GeoProjection.Wgs84ToUnity(24.8495, 66.9971, 0.8f), amount = 900 }
        };

        public static MapLandmarkDef[] GetLandmarks() => new[]
        {
            new MapLandmarkDef { label = "EMPRESS MKT", lat = 24.8615, lng = 67.0289, unityPosition = GeoProjection.Wgs84ToUnity(24.8615, 67.0289) },
            new MapLandmarkDef { label = "MAZAR-E-QUAID", lat = 24.8754, lng = 67.0409, unityPosition = GeoProjection.Wgs84ToUnity(24.8754, 67.0409) },
            new MapLandmarkDef { label = "BURNS RD", lat = 24.8578, lng = 67.0185, unityPosition = GeoProjection.Wgs84ToUnity(24.8578, 67.0185) },
            new MapLandmarkDef { label = "METROPOLE", lat = 24.8512, lng = 67.0316, unityPosition = GeoProjection.Wgs84ToUnity(24.8512, 67.0316) },
            new MapLandmarkDef { label = "TEEN TALWAR", lat = 24.8286, lng = 67.0328, unityPosition = GeoProjection.Wgs84ToUnity(24.8286, 67.0328) },
            new MapLandmarkDef { label = "SEA VIEW", lat = 24.7942, lng = 67.0372, unityPosition = GeoProjection.Wgs84ToUnity(24.7942, 67.0372) },
            new MapLandmarkDef { label = "TOWER", lat = 24.8495, lng = 66.9965, unityPosition = GeoProjection.Wgs84ToUnity(24.8495, 66.9965) },
            new MapLandmarkDef { label = "PORT / KEAMARI", lat = 24.8300, lng = 66.9862, unityPosition = GeoProjection.Wgs84ToUnity(24.8300, 66.9862) },
            new MapLandmarkDef { label = "NURSERY", lat = 24.8614, lng = 67.0630, unityPosition = GeoProjection.Wgs84ToUnity(24.8614, 67.0630) },
            new MapLandmarkDef { label = "KARSAZ", lat = 24.8712, lng = 67.0908, unityPosition = GeoProjection.Wgs84ToUnity(24.8712, 67.0908) },
            new MapLandmarkDef { label = "GURU MANDIR", lat = 24.8794, lng = 67.0432, unityPosition = GeoProjection.Wgs84ToUnity(24.8794, 67.0432) },
            new MapLandmarkDef { label = "LYARI", lat = 24.8726, lng = 66.9956, unityPosition = GeoProjection.Wgs84ToUnity(24.8726, 66.9956) }
        };

        public static StuntJumpDef[] GetStuntJumps() => new[]
        {
            new StuntJumpDef { id = "stunt_seaview", name = "Sea View Launch", lat = 24.7945, lng = 67.0355, unityPosition = GeoProjection.Wgs84ToUnity(24.7945, 67.0355), headingRad = GeoProjection.HeadingFromThree(Mathf.PI * 0.45f), reward = 1800 },
            new StuntJumpDef { id = "stunt_shahrah", name = "Nursery Overpass Ramp", lat = 24.8634, lng = 67.0692, unityPosition = GeoProjection.Wgs84ToUnity(24.8634, 67.0692), headingRad = GeoProjection.HeadingFromThree(Mathf.PI * 0.44f), reward = 2200 },
            new StuntJumpDef { id = "stunt_karsaz", name = "Karsaz Boulevard Jump", lat = 24.8682, lng = 67.0825, unityPosition = GeoProjection.Wgs84ToUnity(24.8682, 67.0825), headingRad = GeoProjection.HeadingFromThree(Mathf.PI * 0.42f), reward = 2400 },
            new StuntJumpDef { id = "stunt_port", name = "Native Jetty Crane Leap", lat = 24.8355, lng = 66.9915, unityPosition = GeoProjection.Wgs84ToUnity(24.8355, 66.9915), headingRad = GeoProjection.HeadingFromThree(Mathf.PI * 0.92f), reward = 2000 },
            new StuntJumpDef { id = "stunt_mazar", name = "Mazar Terrace Jump", lat = 24.8712, lng = 67.0372, unityPosition = GeoProjection.Wgs84ToUnity(24.8712, 67.0372), headingRad = GeoProjection.HeadingFromThree(0.25f), reward = 1900 },
            new StuntJumpDef { id = "stunt_burns", name = "Fresco Street Boost", lat = 24.8568, lng = 67.0205, unityPosition = GeoProjection.Wgs84ToUnity(24.8568, 67.0205), headingRad = GeoProjection.HeadingFromThree(-Mathf.PI * 0.35f), reward = 1750 }
        };

        public static SpeedTrapDef[] GetSpeedTraps() => new[]
        {
            new SpeedTrapDef { id = "trap_shahrah_1", name = "Shahrah Nursery Cam", lat = 24.8618, lng = 67.0612, unityPosition = GeoProjection.Wgs84ToUnity(24.8618, 67.0612), targetKmh = 95f, reward = 900 },
            new SpeedTrapDef { id = "trap_shahrah_2", name = "Baloch Colony Radar", lat = 24.8655, lng = 67.0752, unityPosition = GeoProjection.Wgs84ToUnity(24.8655, 67.0752), targetKmh = 110f, reward = 1200 },
            new SpeedTrapDef { id = "trap_seaview", name = "Edhi Ave Beach Cam", lat = 24.7950, lng = 67.0410, unityPosition = GeoProjection.Wgs84ToUnity(24.7950, 67.0410), targetKmh = 90f, reward = 950 },
            new SpeedTrapDef { id = "trap_clifton", name = "Teen Talwar Radar", lat = 24.8286, lng = 67.0332, unityPosition = GeoProjection.Wgs84ToUnity(24.8286, 67.0332), targetKmh = 85f, reward = 850 },
            new SpeedTrapDef { id = "trap_majinnah", name = "M.A. Jinnah Speed Cam", lat = 24.8618, lng = 67.0180, unityPosition = GeoProjection.Wgs84ToUnity(24.8618, 67.0180), targetKmh = 75f, reward = 750 },
            new SpeedTrapDef { id = "trap_port", name = "Mai Kolachi Express Cam", lat = 24.8365, lng = 67.0010, unityPosition = GeoProjection.Wgs84ToUnity(24.8365, 67.0010), targetKmh = 95f, reward = 1000 }
        };

        public static RespawnPointDef[] GetHospitalRespawns() => new[]
        {
            new RespawnPointDef { id = "hosp_jpmc", name = "Jinnah Postgraduate Hospital", lat = 24.8522, lng = 67.0442, unityPosition = GeoProjection.Wgs84ToUnity(24.8522, 67.0442), headingRad = GeoProjection.HeadingFromThree(0f) },
            new RespawnPointDef { id = "hosp_civil", name = "Civil Hospital Saddar", lat = 24.8592, lng = 67.0102, unityPosition = GeoProjection.Wgs84ToUnity(24.8592, 67.0102), headingRad = GeoProjection.HeadingFromThree(0.4f) },
            new RespawnPointDef { id = "hosp_southcity", name = "Clifton South City Hospital", lat = 24.8192, lng = 67.0298, unityPosition = GeoProjection.Wgs84ToUnity(24.8192, 67.0298), headingRad = GeoProjection.HeadingFromThree(-Mathf.PI * 0.5f) }
        };

        public static RespawnPointDef[] GetThanaRespawns() => new[]
        {
            new RespawnPointDef { id = "thana_preedy", name = "Preedy Police Station", lat = 24.8602, lng = 67.0268, unityPosition = GeoProjection.Wgs84ToUnity(24.8602, 67.0268), headingRad = GeoProjection.HeadingFromThree(0f) },
            new RespawnPointDef { id = "thana_clifton", name = "Clifton Thana", lat = 24.8240, lng = 67.0345, unityPosition = GeoProjection.Wgs84ToUnity(24.8240, 67.0345), headingRad = GeoProjection.HeadingFromThree(0f) },
            new RespawnPointDef { id = "thana_tipu", name = "Shahrah-e-Faisal Thana", lat = 24.8635, lng = 67.0685, unityPosition = GeoProjection.Wgs84ToUnity(24.8635, 67.0685), headingRad = GeoProjection.HeadingFromThree(Mathf.PI * 0.5f) }
        };

        public static MissionSeed[] GetMissionSeeds() => new[]
        {
            new MissionSeed
            {
                id = "story_chai_run",
                title = "Chai Run at Saddar",
                category = MissionCategory.Story,
                district = DistrictId.Saddar,
                reward = 3500,
                timeLimit = 90f,
                recommendedVehicle = VehicleId.Mehran,
                description = "Pick up fresh chai near Empress Market and weave across Zaibunnisa Street to Burns Road.",
                checkpoints = new[] {
                    Cp(24.8615, 67.0289, "Empress Market"),
                    Cp(24.8632, 67.0294, "M.A. Jinnah North"),
                    Cp(24.8599, 67.0165, "Urdu Bazaar Turn"),
                    Cp(24.8578, 67.0185, "Burns Road Fresco")
                }
            },
            new MissionSeed
            {
                id = "story_mazar_dusk",
                title = "Mazar-e-Quaid Procession",
                category = MissionCategory.Story,
                district = DistrictId.Mazar,
                reward = 5000,
                timeLimit = 110f,
                recommendedVehicle = VehicleId.Corolla,
                description = "Cruise from Metropole down Shahrah-e-Faisal and Shahrah-e-Qaideen to Mazar-e-Quaid.",
                checkpoints = new[] {
                    Cp(24.8512, 67.0316, "Metropole Hotel"),
                    Cp(24.8568, 67.0518, "FTC Flyover"),
                    Cp(24.8614, 67.0630, "Nursery Turn"),
                    Cp(24.8754, 67.0409, "Mazar-e-Quaid Plaza", 14f)
                }
            },
            new MissionSeed
            {
                id = "delivery_burns_food",
                title = "Burns Road BBQ Express",
                category = MissionCategory.Delivery,
                district = DistrictId.BurnsRoad,
                reward = 4200,
                timeLimit = 115f,
                recommendedVehicle = VehicleId.Qingqi,
                description = "Rush piping-hot biryani from Burns Road past Metropole & Teen Talwar straight to Sea View.",
                checkpoints = new[] {
                    Cp(24.8554, 67.0196, "Food Order Pickup"),
                    Cp(24.8505, 67.0270, "Metropole Junction", 16f),
                    Cp(24.8286, 67.0328, "Teen Talwar", 16f),
                    Cp(24.7942, 67.0372, "Sea View Drop-off", 14f)
                }
            },
            new MissionSeed
            {
                id = "delivery_port_cargo",
                title = "Karachi Port Courier",
                category = MissionCategory.Delivery,
                district = DistrictId.Port,
                reward = 6500,
                timeLimit = 140f,
                recommendedVehicle = VehicleId.Bus,
                description = "Transport urgent dockyard manifests from Native Jetty across Mai Kolachi to Clifton and FTC.",
                checkpoints = new[] {
                    Cp(24.8390, 66.9945, "Native Jetty Gate", 14f),
                    Cp(24.8330, 67.0225, "Mai Kolachi Bridge", 14f),
                    Cp(24.8286, 67.0328, "Teen Talwar", 16f),
                    Cp(24.8322, 67.0558, "Submarine Chowk", 16f),
                    Cp(24.8568, 67.0518, "FTC Expressway", 14f)
                }
            },
            new MissionSeed
            {
                id = "challenge_shahrah_sprint",
                title = "Shahrah-e-Faisal Sprint",
                category = MissionCategory.Challenge,
                district = DistrictId.Shahrah,
                reward = 5500,
                timeLimit = 110f,
                recommendedVehicle = VehicleId.Civic,
                description = "High-speed highway sprint from Nursery past Karsaz and Stadium Road to Hassan Square.",
                checkpoints = new[] {
                    Cp(24.8614, 67.0630, "Nursery Start", 14f),
                    Cp(24.8712, 67.0908, "Karsaz Junction", 14f),
                    Cp(24.8902, 67.0752, "National Stadium", 12f),
                    Cp(24.8962, 67.0715, "Hassan Square", 14f),
                    Cp(24.8794, 67.0432, "Guru Mandir Finish", 16f)
                }
            },
            new MissionSeed
            {
                id = "challenge_seaview_drift",
                title = "Sea View Coastal Circuit",
                category = MissionCategory.Challenge,
                district = DistrictId.Clifton,
                reward = 6000,
                timeLimit = 130f,
                recommendedVehicle = VehicleId.Yamaha,
                description = "Blast along the curved Arabian Sea Marine Drive from Boat Basin past Sea View into DHA.",
                checkpoints = new[] {
                    Cp(24.8148, 66.9990, "Boat Basin West", 12f),
                    Cp(24.8086, 67.0165, "Clifton Block 2"),
                    Cp(24.7942, 67.0372, "Sea View Main", 12f),
                    Cp(24.7832, 67.0545, "DHA Phase 6 Coast", 12f),
                    Cp(24.8058, 67.0612, "DHA Sunset Blvd", 12f)
                }
            }
        };
    }
}
