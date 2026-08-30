#pragma once

#include <array>
#include <string>
#include <string_view>

namespace gridline::fracture {

inline constexpr int stateSchemaVersion = 1;
inline constexpr int parameterCount = 85;
inline constexpr int maximumBands = 8;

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
    bool discrete;
    bool automatable;
};

inline constexpr std::array globalParameters {
    ParameterDefinition { "mode", "Engine mode", 0, 1, 0, 1, "", ParameterCurve::linear, true, true },
    ParameterDefinition { "band_count", "Band count", 1, 8, 4, 1, "bands", ParameterCurve::linear, true, true },
    ParameterDefinition { "input_gain", "Input", -40, 12, 0, 0.1f, "dB", ParameterCurve::linear, false, true },
    ParameterDefinition { "oversampling", "Oversampling", 0, 2, 1, 1, "", ParameterCurve::linear, true, true },
    ParameterDefinition { "engine_mix", "Engine mix", 0, 100, 100, 1, "%", ParameterCurve::linear, false, true },
    ParameterDefinition { "filter_type", "Filter type", 0, 11, 0, 1, "", ParameterCurve::linear, true, true },
    ParameterDefinition { "filter_cutoff", "Filter cutoff", 20, 20000, 12000, 1, "Hz", ParameterCurve::logarithmic, false, true },
    ParameterDefinition { "filter_resonance", "Filter resonance", 0.1f, 12, 0.71f, 0.01f, "Q", ParameterCurve::logarithmic, false, true },
    ParameterDefinition { "compressor_enabled", "Compressor", 0, 1, 1, 1, "", ParameterCurve::linear, true, true },
    ParameterDefinition { "compressor_threshold", "Compressor threshold", -60, 0, -18, 0.1f, "dB", ParameterCurve::linear, false, true },
    ParameterDefinition { "compressor_ratio", "Compressor ratio", 1, 20, 4, 0.1f, ":1", ParameterCurve::linear, false, true },
    ParameterDefinition { "compressor_attack", "Compressor attack", 0.1f, 100, 8, 0.1f, "ms", ParameterCurve::logarithmic, false, true },
    ParameterDefinition { "compressor_release", "Compressor release", 10, 1000, 120, 1, "ms", ParameterCurve::logarithmic, false, true },
    ParameterDefinition { "compressor_makeup", "Compressor makeup", 0, 30, 3, 0.1f, "dB", ParameterCurve::linear, false, true },
    ParameterDefinition { "sidechain_hpf", "Sidechain high-pass", 20, 1000, 90, 1, "Hz", ParameterCurve::logarithmic, false, true },
    ParameterDefinition { "feedback_amount", "Feedback amount", 0, 95, 0, 0.1f, "%", ParameterCurve::linear, false, true },
    ParameterDefinition { "feedback_attack", "Feedback attack", 0.1f, 1000, 20, 0.1f, "ms", ParameterCurve::logarithmic, false, true },
    ParameterDefinition { "feedback_decay", "Feedback decay", 10, 2000, 350, 1, "ms", ParameterCurve::logarithmic, false, true },
    ParameterDefinition { "agc_enabled", "Auto gain", 0, 1, 0, 1, "", ParameterCurve::linear, true, true },
    ParameterDefinition { "dc_block", "DC block", 0, 1, 1, 1, "", ParameterCurve::linear, true, true },
    ParameterDefinition { "bypass", "Bypass", 0, 1, 0, 1, "", ParameterCurve::linear, true, true },
    ParameterDefinition { "output_gain", "Output", -60, 12, -3, 0.1f, "dB", ParameterCurve::linear, false, true },
};

inline constexpr std::array crossoverDefaults { 120.0f, 350.0f, 900.0f, 2200.0f, 5200.0f, 10000.0f, 16000.0f };
inline constexpr std::array algorithmDefaults { 2.0f, 16.0f, 25.0f, 6.0f, 14.0f, 30.0f, 37.0f, 19.0f };
inline constexpr std::array bandParameterSuffixes { "algorithm", "control_a", "control_b", "control_c", "gain", "mute", "solo" };

inline std::string crossoverParameterId(int crossover) {
    return "crossover_" + std::to_string(crossover);
}

inline std::string bandParameterId(int band, std::string_view suffix) {
    return "band_" + std::to_string(band) + "_" + std::string(suffix);
}

} // namespace gridline::fracture
