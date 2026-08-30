#pragma once

#include <array>
#include <string_view>

namespace gridline::compressor {

inline constexpr int stateSchemaVersion = 2;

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
    ParameterDefinition { "threshold", "Threshold", -60.0f, 0.0f, -18.0f, 0.1f, "dB", ParameterCurve::linear, true },
    ParameterDefinition { "ratio", "Ratio", 0.4f, 30.0f, 4.0f, 0.1f, ":1", ParameterCurve::logarithmic, true },
    ParameterDefinition { "makeup", "Gain", -30.0f, 30.0f, 0.0f, 0.1f, "dB", ParameterCurve::linear, true },
    ParameterDefinition { "sidechain", "Sidechain Input", 0.0f, 1.0f, 0.0f, 1.0f, "", ParameterCurve::linear, false },
    ParameterDefinition { "attack", "Attack", 0.0f, 400.0f, 10.0f, 0.1f, "ms", ParameterCurve::logarithmic, true },
    ParameterDefinition { "release", "Release", 1.0f, 4000.0f, 250.0f, 1.0f, "ms", ParameterCurve::logarithmic, true },
    ParameterDefinition { "type", "Knee Type", 0.0f, 7.0f, 1.0f, 1.0f, "", ParameterCurve::linear, true },
    ParameterDefinition { "report_latency", "Report Latency", 0.0f, 1.0f, 1.0f, 1.0f, "", ParameterCurve::linear, false },
};

} // namespace gridline::compressor
