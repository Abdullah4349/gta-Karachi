using Karachi.Core;
using UnityEngine;

namespace Karachi.AI
{
    public struct CityLifeState
    {
        public string rushLabel;
        public float trafficDensityFactor;
        public float pedestrianDensityFactor;
        public float shopsOpenRatio;
        public bool chaiDhabasOpen;
        public bool nightlifeActive;
    }

    public static class CityLifeSchedule
    {
        public static CityLifeState Evaluate(float timeOfDay, bool isRaining)
        {
            float h = ((timeOfDay % 24f) + 24f) % 24f;
            float rainPenalty = isRaining ? 0.78f : 1.0f;

            var s = new CityLifeState
            {
                rushLabel = "Quiet Dawn",
                trafficDensityFactor = 0.42f,
                pedestrianDensityFactor = 0.32f,
                shopsOpenRatio = 0.22f,
                chaiDhabasOpen = true,
                nightlifeActive = false
            };

            if (h >= 7.0f && h < 10.5f)
            {
                s.rushLabel = "Morning Rush";
                s.trafficDensityFactor = 0.94f;
                s.pedestrianDensityFactor = 0.85f;
                s.shopsOpenRatio = 0.68f;
            }
            else if (h >= 10.5f && h < 16.5f)
            {
                s.rushLabel = "Busy Afternoon";
                s.trafficDensityFactor = 0.82f;
                s.pedestrianDensityFactor = 0.76f;
                s.shopsOpenRatio = 0.98f;
            }
            else if (h >= 16.5f && h < 21.0f)
            {
                s.rushLabel = "Evening Congestion";
                s.trafficDensityFactor = 1.0f;
                s.pedestrianDensityFactor = 0.96f;
                s.shopsOpenRatio = 0.95f;
                s.nightlifeActive = true;
            }
            else if (h >= 21.0f || h < 1.5f)
            {
                s.rushLabel = "Night Markets & Chai";
                s.trafficDensityFactor = 0.64f;
                s.pedestrianDensityFactor = 0.74f;
                s.shopsOpenRatio = 0.56f;
                s.nightlifeActive = true;
            }
            else
            {
                s.rushLabel = "Late Night";
                s.trafficDensityFactor = 0.34f;
                s.pedestrianDensityFactor = 0.24f;
                s.shopsOpenRatio = 0.16f;
                s.chaiDhabasOpen = false;
            }

            s.trafficDensityFactor *= rainPenalty;
            s.pedestrianDensityFactor *= isRaining ? 0.62f : 1.0f;
            return s;
        }

        public static float GetDriverSpeedMult(DriverPersonality p) => p switch
        {
            DriverPersonality.Cautious => 0.8f,
            DriverPersonality.KarachiFast => 1.24f,
            _ => 1.0f
        };
    }

    public static class NpcDialogueDatabase
    {
        public static readonly string[] CalmLines = {
            "Assalam-o-Alaikum! Traffic near Saddar is moving briskly today.",
            "Watch out for buses turning wide around Empress Market.",
            "Clifton Sea View breeze feels amazing around sunset!",
            "If you drive fast past speed cameras, the flash will catch you.",
            "Try switching radio stations while cruising Shahrah-e-Faisal.",
            "A fresh plate from Burns Road fixes any rough day.",
            "Heard the bridge near KPT gets packed right after five.",
            "These new potholes near Saddar will rattle your suspension!"
        };

        public static readonly string[] VendorLines = {
            "Hot doodh patti chai and bun kabab right here! Take a break from traffic.",
            "Fresh mangoes and chaat! Best prices on this whole street.",
            "Park neatly outside—people rush through this corner all day.",
            "Garam samosay, fresh pakoray! Two minutes and your tea is ready, brother.",
            "Cold sugarcane juice, freshly pressed! Beat the Karachi heat!"
        };

        public static readonly string[] PoliceLines = {
            "Keep it peaceful out here, citizen. We are watching the roads.",
            "Stay off the sidewalks when driving and obey speed limits.",
            "Report any trouble immediately—patrol units are close by.",
            "Keep your papers ready if you cross the next checkpoint."
        };

        public static readonly string[] ToughLines = {
            "Keep walking, brother. This block belongs to people who know the streets.",
            "Drive carefully around here or you will regret it.",
            "Look where you are going before bumping into me.",
            "You want trouble? Keep revving that engine on my street."
        };

        public static readonly string[] ScaredLines = {
            "Please, stay away! Call the police—something crazy is happening!",
            "Everybody run! Someone is causing trouble on this street!",
            "Get back! I just want to go home safely!",
            "Ya Allah, someone stop this madness!"
        };

        public static readonly string[] AngryLines = {
            "Back off right now! You are asking for trouble!",
            "Hey! Keep your hands to yourself!",
            "That was a huge mistake—stay back!",
            "Are you blind?! Watch the road before you hit someone!"
        };

        public static readonly string[] AmbientLines = {
            "Arre bhai, side please!",
            "Fresh chai, hot chai!",
            "Traffic on Shahrah-e-Faisal is wild today.",
            "Did you catch the cricket match last night?",
            "This heat is no joke—let us grab cold drinks near Burns Road.",
            "Sea breeze is picking up nicely from Clifton.",
            "Honk one more time, boss, the signal is still red!",
            "Save me a plate of biryani!"
        };

        public static readonly string[] TrafficHornCalls = {
            "Move it, brother! The light turned green!",
            "Hey! Use your indicators before cutting across!",
            "Slow down! This is not a racetrack!",
            "Arre bhai, watch the bumper!"
        };

        public static string PickLine(NpcPersonality personality, string mood)
        {
            string[] pool = mood switch
            {
                "angry" => AngryLines,
                "scared" => ScaredLines,
                _ => personality switch
                {
                    NpcPersonality.Police => PoliceLines,
                    NpcPersonality.Vendor => VendorLines,
                    NpcPersonality.Tough => ToughLines,
                    _ => CalmLines
                }
            };
            return pool[Random.Range(0, pool.Length)];
        }
    }
}
