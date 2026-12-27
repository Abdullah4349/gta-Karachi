using System;
using UnityEngine;

namespace Karachi.Core
{
    public enum GameMode { Title, Playing, Paused, Booting, Loading }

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
        Khyber800,
        SaddarKei,
        IndusClassic,
        CliftonRS,
        Commuter70,
        Street125,
        W11Coach,
        ThreeWheelRickshaw,
        HarbourSpeedboat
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
        public bool interact;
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
            VehicleId.Khyber800 => "khyber_800",
            VehicleId.SaddarKei => "saddar_kei",
            VehicleId.IndusClassic => "indus_classic",
            VehicleId.CliftonRS => "clifton_rs",
            VehicleId.Commuter70 => "commuter_70",
            VehicleId.Street125 => "street_125",
            VehicleId.W11Coach => "w11_coach",
            VehicleId.ThreeWheelRickshaw => "three_wheel_rickshaw",
            VehicleId.HarbourSpeedboat => "harbour_speedboat",
            _ => "khyber_800"
        };

        public static bool TryParseVehicleId(string raw, out VehicleId id)
        {
            switch ((raw ?? string.Empty).ToLowerInvariant())
            {
                case "mehran":
                case "khyber_800": id = VehicleId.Khyber800; return true;
                case "alto":
                case "saddar_kei": id = VehicleId.SaddarKei; return true;
                case "corolla":
                case "indus_classic": id = VehicleId.IndusClassic; return true;
                case "civic":
                case "clifton_rs": id = VehicleId.CliftonRS; return true;
                case "cd70":
                case "commuter_70": id = VehicleId.Commuter70; return true;
                case "yamaha":
                case "street_125": id = VehicleId.Street125; return true;
                case "bus":
                case "w11_coach": id = VehicleId.W11Coach; return true;
                case "qingqi":
                case "three_wheel_rickshaw": id = VehicleId.ThreeWheelRickshaw; return true;
                case "boat":
                case "harbour_speedboat": id = VehicleId.HarbourSpeedboat; return true;
                default: id = VehicleId.Khyber800; return false;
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
