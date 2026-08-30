#pragma once

#include <array>
#include <string_view>

namespace gridline::reverb
{
enum class ParameterCurve { linear, logarithmic };

struct ParameterDefinition
{
    std::string_view id;
    std::string_view name;
    float minimum;
    float maximum;
    float defaultValue;
    float step;
    ParameterCurve curve;
    std::string_view unit;
};

inline constexpr unsigned int stateVersion = 1;
inline constexpr std::array parameterDefinitions {
    ParameterDefinition { "mode", "Mid / Side", 0.0f, 1.0f, 0.0f, 1.0f, ParameterCurve::linear, "" },
    ParameterDefinition { "high_cut", "High Cut", 1000.0f, 20000.0f, 12000.0f, 1.0f, ParameterCurve::logarithmic, "Hz" },
    ParameterDefinition { "low_cut", "Low Cut", 20.0f, 2000.0f, 150.0f, 1.0f, ParameterCurve::logarithmic, "Hz" },
    ParameterDefinition { "predelay_ms", "Predelay", 0.0f, 500.0f, 20.0f, 1.0f, ParameterCurve::linear, "ms" },
    ParameterDefinition { "tempo_sync", "Tempo Sync", 0.0f, 1.0f, 0.0f, 1.0f, ParameterCurve::linear, "" },
    ParameterDefinition { "room_size", "Room Size", 0.0f, 1.0f, 0.62f, 0.01f, ParameterCurve::linear, "" },
    ParameterDefinition { "diffusion", "Diffusion", 0.0f, 1.0f, 0.78f, 0.01f, ParameterCurve::linear, "" },
    ParameterDefinition { "mod_depth", "Modulation", 0.0f, 1.0f, 0.12f, 0.01f, ParameterCurve::linear, "" },
    ParameterDefinition { "mod_rate", "Mod Speed", 0.05f, 5.0f, 0.45f, 0.01f, ParameterCurve::logarithmic, "Hz" },
    ParameterDefinition { "bass_multiplier", "Bass Multiplier", 0.25f, 2.0f, 1.15f, 0.01f, ParameterCurve::linear, "x" },
    ParameterDefinition { "bass_crossover", "Bass Crossover", 80.0f, 1000.0f, 250.0f, 1.0f, ParameterCurve::logarithmic, "Hz" },
    ParameterDefinition { "decay_s", "Decay", 0.2f, 20.0f, 3.0f, 0.01f, ParameterCurve::logarithmic, "s" },
    ParameterDefinition { "high_damping", "High Damping", 0.0f, 1.0f, 0.54f, 0.01f, ParameterCurve::linear, "" },
    ParameterDefinition { "dry_level", "Dry Level", 0.0f, 1.0f, 1.0f, 0.01f, ParameterCurve::linear, "" },
    ParameterDefinition { "early_level", "Early Reflections", 0.0f, 1.0f, 0.52f, 0.01f, ParameterCurve::linear, "" },
    ParameterDefinition { "wet_level", "Wet Level", 0.0f, 1.0f, 0.48f, 0.01f, ParameterCurve::linear, "" },
    ParameterDefinition { "stereo_separation", "Stereo Separation", -1.0f, 1.0f, 0.3f, 0.01f, ParameterCurve::linear, "" },
};

constexpr const ParameterDefinition* findParameter(std::string_view id)
{
    for (const auto& parameter : parameterDefinitions)
        if (parameter.id == id)
            return &parameter;
    return nullptr;
}
} // namespace gridline::reverb
