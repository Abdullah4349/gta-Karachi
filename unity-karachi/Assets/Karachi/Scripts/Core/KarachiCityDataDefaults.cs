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

    /// <summary>
    /// Original Greater Karachi city seed data used to materialize district, neighborhood, NPC, landmark, and respawn assets.
    /// </summary>
    public static class KarachiCityDataDefaults
    {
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
                    "Burns Road smells incredible in the evening—take a slow drive through the food street."
                },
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
                    "Keep your tyres and suspension checked; the roads around Saddar can be rough.",
                    "Teen Talwar down Clifton Road is a smooth cruise right now."
                },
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
                    "Evening traffic builds near Nursery and Baloch Colony; plan your turns carefully."
                },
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
            }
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


    }
}
