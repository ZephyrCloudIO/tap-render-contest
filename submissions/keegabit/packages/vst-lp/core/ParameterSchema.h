#pragma once

#include <array>
#include <string_view>

namespace gridline::lp {

inline constexpr int stateSchemaVersion = 1;

enum class ParameterCurve { linear, logarithmic };

struct ParameterDefinition {
    std::string_view id;
    std::string_view name;
    float minimum;
    float maximum;
    float defaultValue;
    float step;
    std::string_view unit;
    ParameterCurve curve;
    bool automatable;
};

inline constexpr std::array parameters {
    ParameterDefinition { "cutoff", "Cutoff", 20.0f, 20000.0f, 8000.0f, 1.0f, "Hz", ParameterCurve::logarithmic, true },
    ParameterDefinition { "resonance", "Resonance", 0.1f, 20.0f, 0.70710678f, 0.001f, "Q", ParameterCurve::logarithmic, true },
};

} // namespace gridline::lp
