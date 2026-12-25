using System;
using UnityEngine;

namespace Karachi.Core
{
    public enum GameMode { Title, Playing, Paused }

    public enum DistrictId
    {
        Saddar,
        Mazar,
        Shahrah,
        BurnsRoad,
        Lyari,
        Clifton,
        Port
    }

    public enum KarachiZoneGroup
    {
        Historic,
        Central,
        Northern,
        EasternSouthern
    }

    public enum VehicleId
    {
        Mehran,
        Alto,
        Corolla,
        Civic,
        Cd70,
        Yamaha,
        Bus,
        Qingqi,
        Boat
    }

    public enum VehicleCategory { Car, Bike, Bus, Rickshaw, Boat }
    public enum DriveType { Fwd, Rwd, Awd }
    public enum WeatherMode { Clear, Haze, Rain }
    public enum TimePreset { Morning, Noon, Golden, Night }
    public enum GraphicsQuality { Low, Medium, High, Ultra }
    public enum ShadowPreset { Off, Low, Medium, High }
    public enum ViewDistancePreset { Near, Medium, Far, Ultra }
    public enum EffectsPreset { Low, Medium, High }
    public enum CameraPreset { Chase, Wide, Close, Hood }
    public enum MobileSteerMode { Buttons, Joystick }
    public enum SurfaceType { Asphalt, Sand, Offroad, Water }
    public enum HeadlightMode { Auto, On, Off }
    public enum RadioStationId { Off, Synthwave, Qawwali, RetroFm, Lofi }
    public enum LifeState { Alive, Wasted, Busted }
    public enum WeaponId { Unarmed, Pistol }
    public enum MissionCategory { Story, Delivery, Challenge }

    public enum NpcPersonality { Calm, Timid, Tough, Vendor, Police }
    public enum DriverPersonality { Cautious, Normal, KarachiFast }
    public enum NpcAiState
    {
        Idle,
        Walking,
        Talking,
        Observing,
        Waiting,
        Interacting,
        Scared,
        Reporting,
        Fleeing,
        Fighting,
        Defending,
        Stunned,
        Knockdown,
        Recovering
    }

    public enum RoundaboutMonumentType
    {
        Talwar3,
        Talwar2,
        Submarine,
        Charminar,
        Clock,
        Star5,
        Fountain,
        Pillar,
        Garden
    }

    [Serializable]
    public struct GeoCoord
    {
        public double lat;
        public double lng;

        public GeoCoord(double lat, double lng)
        {
            this.lat = lat;
            this.lng = lng;
        }
    }

    [Serializable]
    public struct KarachiNeighborhoodDef
    {
        public string id;
        public string name;
        public string urdu;
        public KarachiZoneGroup group;
        public double lat;
        public double lng;
        public Vector3 unityPosition;
        public float buildingDensity;
        public float avgHeight;
        public float maxHeight;
        public string style;
    }

    [Serializable]
    public struct NpcContactDef
    {
        public string id;
        public string name;
        public string role;
        public DistrictId district;
        public double lat;
        public double lng;
        public Vector3 unityPosition;
        public float headingRad;
        public Color shirtColor;
        public string[] lines;
        public string missionId;
    }

    [Serializable]
    public struct CashPickupDef
    {
        public string id;
        public double lat;
        public double lng;
        public Vector3 unityPosition;
        public int amount;
    }

    [Serializable]
    public struct MapLandmarkDef
    {
        public string label;
        public double lat;
        public double lng;
        public Vector3 unityPosition;
    }

    [Serializable]
    public struct StuntJumpDef
    {
        public string id;
        public string name;
        public double lat;
        public double lng;
        public Vector3 unityPosition;
        public float headingRad;
        public int reward;
    }

    [Serializable]
    public struct SpeedTrapDef
    {
        public string id;
        public string name;
        public double lat;
        public double lng;
        public Vector3 unityPosition;
        public float targetKmh;
        public int reward;
    }

    [Serializable]
    public struct RespawnPointDef
    {
        public string id;
        public string name;
        public double lat;
        public double lng;
        public Vector3 unityPosition;
        public float headingRad;
    }

    [Serializable]
    public struct MissionCheckpointDef
    {
        public double lat;
        public double lng;
        public Vector3 unityPosition;
        public string label;
        public float radius;
    }

    [Serializable]
    public struct VirtualInputState
    {
        public float moveX;
        public float moveY;
        public bool throttle;
        public bool brake;
        public bool steerLeft;
        public bool steerRight;
        public bool handbrake;
        public bool sprint;
        public bool jump;
        public bool horn;
        public bool boost;
        public bool attack;
        public bool aim;
        public float throttleAmount;
        public float brakeAmount;
    }

    public static class KarachiIdExtensions
    {
        public static string ToKey(this VehicleId id) => id switch
        {
            VehicleId.Mehran => "mehran",
            VehicleId.Alto => "alto",
            VehicleId.Corolla => "corolla",
            VehicleId.Civic => "civic",
            VehicleId.Cd70 => "cd70",
            VehicleId.Yamaha => "yamaha",
            VehicleId.Bus => "bus",
            VehicleId.Qingqi => "qingqi",
            VehicleId.Boat => "boat",
            _ => "mehran"
        };

        public static bool TryParseVehicleId(string raw, out VehicleId id)
        {
            switch ((raw ?? string.Empty).ToLowerInvariant())
            {
                case "mehran": id = VehicleId.Mehran; return true;
                case "alto": id = VehicleId.Alto; return true;
                case "corolla": id = VehicleId.Corolla; return true;
                case "civic": id = VehicleId.Civic; return true;
                case "cd70": id = VehicleId.Cd70; return true;
                case "yamaha": id = VehicleId.Yamaha; return true;
                case "bus": id = VehicleId.Bus; return true;
                case "qingqi": id = VehicleId.Qingqi; return true;
                case "boat": id = VehicleId.Boat; return true;
                default: id = VehicleId.Mehran; return false;
            }
        }

        public static string ToKey(this DistrictId id) => id switch
        {
            DistrictId.Saddar => "saddar",
            DistrictId.Mazar => "mazar",
            DistrictId.Shahrah => "shahrah",
            DistrictId.BurnsRoad => "burns_road",
            DistrictId.Lyari => "lyari",
            DistrictId.Clifton => "clifton",
            DistrictId.Port => "port",
            _ => "saddar"
        };
    }
}
