using System;
using System.Collections.Generic;
using Karachi.Core;
using UnityEngine;
using Unity.Scripting.LifecycleManagement;

namespace Karachi.GeoOsm
{
    [Serializable]
    public class KarachiFlyoverDef
    {
        public string id;
        public string name;
        public string urdu;
        public double lat;
        public double lng;
        public string roadId;
        public Vector3 unityPosition;
        public float headingRad;
        public float deckLength;
        public float rampLength;
        public float width;
        public float deckY;
        public float deckThickness = 0.65f;
        public bool isWaterBridge;
    }

    [Serializable]
    public class KarachiRoundaboutDef
    {
        public string id;
        public string name;
        public string urdu;
        public double lat;
        public double lng;
        public Vector3 unityPosition;
        public float outerRadius;
        public float innerRadius;
        public RoundaboutMonumentType monumentType;
    }

    /// <summary>
    /// All 21 Karachi flyovers + 6 coastal/water bridges (27 total) and 17 Chowrangi roundabouts,
    /// converted cleanly into Unity world coordinates (+Z North).
    /// </summary>
    [NoAutoStaticsCleanup]
    public static class KarachiStructuresData
    {
        public static readonly KarachiFlyoverDef[] Flyovers;
        public static readonly KarachiFlyoverDef[] WaterBridges;
        public static readonly KarachiFlyoverDef[] AllBridges;
        public static readonly KarachiRoundaboutDef[] Roundabouts;

        static KarachiStructuresData()
        {
            Flyovers = new[]
            {
                MakeFly("fly_ftc", "FTC Flyover", "ایف ٹی سی فلائی اوور", 24.8568, 67.0518, "osm_shahrah_faisal", Mathf.PI * 0.42f, 56f, 34f, 11.5f, 4.8f, false),
                MakeFly("fly_nursery", "Nursery Flyover", "نرسری فلائی اوور", 24.8614, 67.0630, "osm_shahrah_faisal", Mathf.PI * 0.42f, 58f, 34f, 12.0f, 4.9f, false),
                MakeFly("fly_baloch_colony", "Baloch Colony Flyover", "بلوچ کالونی فلائی اوور", 24.8655, 67.0752, "osm_shahrah_faisal", Mathf.PI * 0.42f, 62f, 36f, 12.0f, 5.0f, false),
                MakeFly("fly_karsaz", "Karsaz Flyover", "کارساز فلائی اوور", 24.8712, 67.0908, "osm_shahrah_faisal", Mathf.PI * 0.42f, 66f, 36f, 12.5f, 5.0f, false),
                MakeFly("fly_drigh_road", "Drigh Road Flyover", "ڈرگ روڈ فلائی اوور", 24.8788, 67.1105, "osm_shahrah_faisal", Mathf.PI * 0.42f, 70f, 38f, 12.5f, 5.1f, false),
                MakeFly("fly_natha_khan", "Natha Khan Flyover", "نتھا خان فلائی اوور", 24.8842, 67.1365, "osm_shahrah_faisal", Mathf.PI * 0.42f, 60f, 34f, 12.0f, 4.9f, false),
                MakeFly("fly_malir_halt", "Malir Halt Flyover", "ملیر ہالٹ فلائی اوور", 24.8925, 67.1965, "osm_shahrah_faisal", Mathf.PI * 0.42f, 64f, 36f, 12.0f, 5.0f, false),
                MakeFly("fly_clifton_bridge", "Clifton Bridge", "کلفٹن پل", 24.8355, 67.0325, "osm_clifton_road", 0f, 44f, 28f, 11.5f, 4.6f, false),
                MakeFly("fly_native_jetty", "Native Jetty (Jinnah) Bridge", "نیٹو جیٹی پل", 24.8390, 66.9945, "osm_mai_kolachi", Mathf.PI * 0.85f, 60f, 32f, 12.0f, 4.8f, true),
                MakeFly("fly_mai_kolachi", "Mai Kolachi Bridge", "مائی کولاچی پل", 24.8330, 67.0225, "osm_mai_kolachi_east", Mathf.PI * 0.6f, 56f, 32f, 11.5f, 4.7f, true),
                MakeFly("fly_gizri_bridge", "Gizri Creek Bridge", "گزری پل", 24.8336, 67.0785, "osm_gizri_korangi_bridge", Mathf.PI * 0.52f, 88f, 34f, 12.0f, 4.9f, true),
                MakeFly("fly_qayyumabad", "Qayyumabad Flyover", "قیوم آباد فلائی اوور", 24.8368, 67.0840, "osm_korangi_road", Mathf.PI * 0.55f, 54f, 32f, 12.0f, 4.8f, false),
                MakeFly("fly_teen_hatti", "Teen Hatti Flyover", "تین ہٹی فلائی اوور", 24.8888, 67.0462, "osm_shahrah_pakistan", Mathf.PI * 0.92f, 52f, 32f, 11.5f, 4.8f, false),
                MakeFly("fly_liaquatabad", "Liaquatabad (Gharibabad) Flyover", "لیاقت آباد فلائی اوور", 24.9041, 67.0491, "osm_shahrah_pakistan", Mathf.PI * 0.9f, 56f, 34f, 11.5f, 4.8f, false),
                MakeFly("fly_karimabad", "Karimabad Flyover", "کریم آباد فلائی اوور", 24.9225, 67.0585, "osm_shahrah_pakistan", Mathf.PI * 0.88f, 56f, 32f, 11.5f, 4.8f, false),
                MakeFly("fly_water_pump", "Water Pump Flyover", "واٹر پمپ فلائی اوور", 24.9385, 67.0680, "osm_shahrah_pakistan", Mathf.PI * 0.85f, 54f, 32f, 11.5f, 4.8f, false),
                MakeFly("fly_sohrab_goth", "Sohrab Goth Flyover", "سہراب گوٹھ فلائی اوور", 24.9488, 67.0775, "osm_shahrah_pakistan", Mathf.PI * 0.78f, 64f, 36f, 12.0f, 5.0f, false),
                MakeFly("fly_hassan_square", "Hassan Square Flyover", "حسن اسکوائر فلائی اوور", 24.8962, 67.0715, "osm_university_rd", Mathf.PI * 0.72f, 64f, 36f, 12.0f, 5.0f, false),
                MakeFly("fly_nipa", "NIPA Chowrangi Flyover", "نیپا چورنگی فلائی اوور", 24.9182, 67.0998, "osm_university_rd", Mathf.PI * 0.68f, 64f, 36f, 12.0f, 5.0f, false),
                MakeFly("fly_nazimabad", "Nazimabad Flyover", "ناظم آباد فلائی اوور", 24.9112, 67.0315, "osm_lyari_exp", Mathf.PI * 0.85f, 56f, 32f, 12.0f, 4.9f, false),
                MakeFly("fly_nagan_chowrangi", "Nagan Chowrangi Flyover", "ناگن چورنگی فلائی اوور", 24.9643, 67.0675, "osm_sher_shah_suri", Mathf.PI * 0.85f, 60f, 34f, 12.0f, 5.0f, false)
            };

            WaterBridges = new[]
            {
                MakeFly("wbridge_clifton_lagoon", "Clifton Lagoon Sea Bridge", "کلفٹن لیگون سمندری پل", 24.81225, 67.00618, "osm_seaview_drive", 1.2002f, 320f, 28f, 12.5f, 4.9f, true),
                MakeFly("wbridge_gizri_causeway", "Gizri Marine Causeway Bridge", "گزری میرین پل", 24.77442, 67.07939, "osm_seaview_drive", 1.3431f, 264f, 28f, 12.5f, 4.9f, true),
                MakeFly("wbridge_dha_sunset_creek", "DHA Sunset Creek Bridge", "ڈی ایچ اے سن سیٹ پل", 24.77754, 67.07613, "osm_sunset_blvd", 0.5773f, 226f, 28f, 11.8f, 4.8f, true),
                MakeFly("wbridge_boat_basin_corniche", "Boat Basin Corniche Bridge", "بوٹ بیسن کارنیش پل", 24.82318, 67.01647, "osm_boat_basin_corniche", -1.4473f, 106f, 24f, 11.5f, 4.6f, true),
                MakeFly("wbridge_keamari_channel", "Manora Channel Harbour Bridge", "منوڑہ چینل ہاربر پل", 24.80808, 66.97576, "osm_keamari_promenade", -0.262f, 132f, 26f, 12.0f, 4.9f, true),
                MakeFly("wbridge_lyari_estuary", "Lyari River Estuary Bridge", "لیاری ندی پل", 24.85240, 66.98209, "osm_mauripur_hawkesbay", -1.7867f, 122f, 24f, 11.8f, 4.6f, true)
            };

            AllBridges = new KarachiFlyoverDef[Flyovers.Length + WaterBridges.Length];
            Flyovers.CopyTo(AllBridges, 0);
            WaterBridges.CopyTo(AllBridges, Flyovers.Length);

            Roundabouts = new[]
            {
                MakeRb("rb_teen_talwar", "Teen Talwar Chowrangi", "تین تلوار چورنگی", 24.8286, 67.0328, 19.0f, 8.5f, RoundaboutMonumentType.Talwar3),
                MakeRb("rb_do_talwar", "Do Talwar Chowrangi", "دو تلوار چورنگی", 24.8195, 67.0318, 16.5f, 7.0f, RoundaboutMonumentType.Talwar2),
                MakeRb("rb_submarine", "Submarine Chowk", "سب میرین چوک", 24.8322, 67.0558, 18.0f, 8.0f, RoundaboutMonumentType.Submarine),
                MakeRb("rb_defence_mor", "Defence Mor", "ڈیفنس موڑ", 24.8415, 67.0642, 16.0f, 6.8f, RoundaboutMonumentType.Pillar),
                MakeRb("rb_metropole", "Metropole Chowrangi", "میٹروپول چورنگی", 24.8512, 67.0316, 16.5f, 7.0f, RoundaboutMonumentType.Fountain),
                MakeRb("rb_pidc", "PIDC Chowk", "پی آئی ڈی سی چوک", 24.8454, 67.0264, 15.5f, 6.5f, RoundaboutMonumentType.Pillar),
                MakeRb("rb_tower", "Merewether Tower Chowk", "ٹاور چوک", 24.8495, 66.9965, 16.5f, 7.0f, RoundaboutMonumentType.Clock),
                MakeRb("rb_numaish", "Numaish Chowrangi", "نمائش چورنگی", 24.8675, 67.0345, 17.5f, 7.5f, RoundaboutMonumentType.Fountain),
                MakeRb("rb_guru_mandir", "Guru Mandir Chowrangi", "گرو مندر چورنگی", 24.8794, 67.0432, 17.5f, 7.5f, RoundaboutMonumentType.Fountain),
                MakeRb("rb_jail_chowrangi", "Jail Chowrangi", "جیل چورنگی", 24.8855, 67.0558, 16.5f, 7.0f, RoundaboutMonumentType.Garden),
                MakeRb("rb_char_minar", "Char Minar Chowrangi", "چار مینار چورنگی", 24.8821, 67.0680, 16.5f, 7.0f, RoundaboutMonumentType.Charminar),
                MakeRb("rb_kda_chowrangi", "KDA Chowrangi", "کے ڈی اے چورنگی", 24.9313, 67.0372, 17.0f, 7.5f, RoundaboutMonumentType.Fountain),
                MakeRb("rb_five_star", "Five Star Chowrangi", "فائیو اسٹار چورنگی", 24.9427, 67.0476, 18.0f, 8.0f, RoundaboutMonumentType.Star5),
                MakeRb("rb_sakhi_hassan", "Sakhi Hassan Chowrangi", "سخی حسن چورنگی", 24.9536, 67.0576, 17.0f, 7.2f, RoundaboutMonumentType.Garden),
                MakeRb("rb_jauhar_chowrangi", "Jauhar Chowrangi", "جوہر چورنگی", 24.9065, 67.1380, 17.5f, 7.5f, RoundaboutMonumentType.Pillar),
                MakeRb("rb_korangi_crossing", "Korangi Crossing Chowrangi", "کورنگی کراسنگ چورنگی", 24.8318, 67.1105, 17.0f, 7.2f, RoundaboutMonumentType.Garden),
                MakeRb("rb_boat_basin", "Boat Basin Chowrangi", "بوٹ بیسن چورنگی", 24.8228, 67.0132, 15.0f, 6.2f, RoundaboutMonumentType.Garden)
            };
        }

        private static KarachiFlyoverDef MakeFly(
            string id, string name, string urdu, double lat, double lng, string roadId,
            float threeHeadingRad, float deckLen, float rampLen, float width, float deckY, bool water) =>
            new KarachiFlyoverDef
            {
                id = id,
                name = name,
                urdu = urdu,
                lat = lat,
                lng = lng,
                roadId = roadId,
                unityPosition = GeoProjection.Wgs84ToUnity(lat, lng),
                headingRad = GeoProjection.HeadingFromThree(threeHeadingRad),
                deckLength = deckLen,
                rampLength = rampLen,
                width = width,
                deckY = deckY,
                deckThickness = 0.65f,
                isWaterBridge = water
            };

        private static KarachiRoundaboutDef MakeRb(
            string id, string name, string urdu, double lat, double lng,
            float outerR, float innerR, RoundaboutMonumentType type) =>
            new KarachiRoundaboutDef
            {
                id = id,
                name = name,
                urdu = urdu,
                lat = lat,
                lng = lng,
                unityPosition = GeoProjection.Wgs84ToUnity(lat, lng),
                outerRadius = outerR,
                innerRadius = innerR,
                monumentType = type
            };

        public static Vector2 WorldToFlyoverLocal(KarachiFlyoverDef f, float wx, float wz)
        {
            float dx = wx - f.unityPosition.x;
            float dz = wz - f.unityPosition.z;
            var fwd = GeoProjection.ForwardFromHeading(f.headingRad);
            var right = GeoProjection.RightFromHeading(f.headingRad);
            float u = dx * right.x + dz * right.z;
            float v = dx * fwd.x + dz * fwd.z;
            return new Vector2(u, v);
        }

        public static float SampleFlyoverSurfaceY(float x, float z, float currentY, out KarachiFlyoverDef hitFlyover, out bool onElevatedDeck)
        {
            hitFlyover = null;
            onElevatedDeck = false;
            foreach (var f in AllBridges)
            {
                float maxHalf = f.deckLength * 0.5f + f.rampLength + 1f;
                if (Mathf.Abs(x - f.unityPosition.x) > maxHalf + f.width ||
                    Mathf.Abs(z - f.unityPosition.z) > maxHalf + f.width) continue;

                var uv = WorldToFlyoverLocal(f, x, z);
                if (Mathf.Abs(uv.x) > f.width * 0.5f) continue;

                float halfDeck = f.deckLength * 0.5f;
                float totalHalf = halfDeck + f.rampLength;
                if (Mathf.Abs(uv.y) > totalHalf) continue;

                float rawY;
                if (Mathf.Abs(uv.y) <= halfDeck) rawY = f.deckY;
                else if (uv.y < -halfDeck) rawY = ((uv.y + totalHalf) / f.rampLength) * f.deckY;
                else rawY = ((totalHalf - uv.y) / f.rampLength) * f.deckY;

                if (rawY <= currentY + 1.25f)
                {
                    hitFlyover = f;
                    onElevatedDeck = rawY > 0.35f;
                    return rawY;
                }
            }
            return 0f;
        }

        public static List<(Vector3 pos, float radius)> GetPierPositions(KarachiFlyoverDef f)
        {
            var list = new List<(Vector3, float)>();
            var fwd = GeoProjection.ForwardFromHeading(f.headingRad);
            var offsets = new List<float>();
            if (f.deckLength >= 100f)
            {
                float end = f.deckLength * 0.44f;
                int count = Mathf.Max(4, Mathf.RoundToInt(f.deckLength / 38f) + 1);
                for (int i = 0; i < count; i++)
                {
                    float v = -end + (i / (float)(count - 1)) * (end * 2f);
                    if (Mathf.Abs(v) < 18f && !f.isWaterBridge) continue;
                    offsets.Add(v);
                }
            }
            else if (f.deckLength >= 78f)
            {
                offsets.AddRange(new[] { -f.deckLength * 0.44f, -18f, 18f, f.deckLength * 0.44f });
            }
            else
            {
                offsets.AddRange(new[] { -f.deckLength * 0.44f, f.deckLength * 0.44f });
            }
            float radius = f.isWaterBridge ? 0.92f : 0.72f;
            foreach (var v in offsets)
            {
                list.Add((f.unityPosition + fwd * v, radius));
            }
            return list;
        }

        public static KarachiRoundaboutDef FindRoundaboutAt(float x, float z, float pad = 0f)
        {
            foreach (var rb in Roundabouts)
            {
                float dx = x - rb.unityPosition.x;
                float dz = z - rb.unityPosition.z;
                if (dx * dx + dz * dz < (rb.outerRadius + pad) * (rb.outerRadius + pad)) return rb;
            }
            return null;
        }

        public static KarachiFlyoverDef FindFlyoverFootprint(float x, float z, float padAcross = 4.5f, float padAlong = 5.0f)
        {
            foreach (var f in AllBridges)
            {
                float reach = f.deckLength * 0.5f + f.rampLength + padAlong + f.width;
                if (Mathf.Abs(x - f.unityPosition.x) > reach || Mathf.Abs(z - f.unityPosition.z) > reach) continue;
                var uv = WorldToFlyoverLocal(f, x, z);
                if (Mathf.Abs(uv.x) < f.width * 0.5f + padAcross &&
                    Mathf.Abs(uv.y) < f.deckLength * 0.5f + f.rampLength + padAlong)
                {
                    return f;
                }
            }
            return null;
        }
    }
}
