#pragma once

#include <array>
#include <string_view>

namespace gridline::delay {

inline constexpr int stateSchemaVersion = 1;

enum class ParameterCurve { linear, logarithmic, choice };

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
    ParameterDefinition { "input_pan", "Input Pan", -1.0f, 1.0f, 0.0f, 0.01f, "", ParameterCurve::linear, true },
    ParameterDefinition { "input_vol", "Input Volume", 0.0f, 1.0f, 1.0f, 0.01f, "%", ParameterCurve::linear, true },
    ParameterDefinition { "feedback_mode", "Feedback Mode", 0.0f, 2.0f, 0.0f, 1.0f, "", ParameterCurve::choice, true },
    ParameterDefinition { "feedback_vol", "Feedback Volume", 0.0f, 1.0f, 0.35f, 0.01f, "%", ParameterCurve::linear, true },
    ParameterDefinition { "feedback_cut", "Feedback Cutoff", 20.0f, 20000.0f, 6500.0f, 1.0f, "Hz", ParameterCurve::logarithmic, true },
    ParameterDefinition { "time", "Time", 1.0f / 48.0f, 16.0f, 4.0f, 1.0f / 48.0f, "steps", ParameterCurve::linear, true },
    ParameterDefinition { "offset", "Stereo Offset", -500.0f, 500.0f, 0.0f, 1.0f, "ms", ParameterCurve::linear, true },
    ParameterDefinition { "dry_vol", "Dry Volume", 0.0f, 1.0f, 1.0f, 0.01f, "%", ParameterCurve::linear, true },
};

enum class FeedbackMode { normal = 0, invert = 1, pingPong = 2 };

} // namespace gridline::delay
