#pragma once

#include <array>
#include <string_view>

namespace siren
{
enum class ParameterId
{
    oscillatorAEnabled,
    oscillatorBEnabled,
    oscillatorAWavetable,
    oscillatorBWavetable,
    oscillatorAWavetablePosition,
    oscillatorBWavetablePosition,
    oscillatorALevel,
    oscillatorBLevel,
    oscillatorAOctave,
    oscillatorBOctave,
    oscillatorASemitone,
    oscillatorBSemitone,
    oscillatorAUnison,
    oscillatorBUnison,
    oscillatorADetune,
    oscillatorBDetune,
    subEnabled,
    subWaveform,
    subOctave,
    subPan,
    subLevel,
    noiseEnabled,
    noiseType,
    noisePhase,
    noiseRandom,
    noisePitch,
    noisePan,
    noiseLevel,
    filterEnabled,
    filterType,
    filterCutoff,
    filterResonance,
    filterPan,
    filterDrive,
    filterBody,
    filterMix,
    filterRouteA,
    filterRouteB,
    filterRouteNoise,
    filterRouteSub,
    amplitudeAttack,
    amplitudeDecay,
    amplitudeSustain,
    amplitudeRelease,
    lfoOneRate,
    macroOne,
    outputGain,
};

enum class ParameterCurve
{
    linear,
    logarithmic,
};

struct ParameterDefinition
{
    ParameterId id;
    std::string_view stableId;
    float minimum;
    float maximum;
    float defaultValue;
    ParameterCurve curve;
    std::string_view unit;
};

inline constexpr unsigned int stateVersion = 9;

inline constexpr std::array parameterDefinitions {
    ParameterDefinition { ParameterId::oscillatorAEnabled, "osc_a_enabled", 0.0f, 1.0f, 1.0f, ParameterCurve::linear, "" },
    ParameterDefinition { ParameterId::oscillatorBEnabled, "osc_b_enabled", 0.0f, 1.0f, 0.0f, ParameterCurve::linear, "" },
    ParameterDefinition { ParameterId::oscillatorAWavetable, "osc_a_wavetable", 0.0f, 11.0f, 2.0f, ParameterCurve::linear, "table" },
    ParameterDefinition { ParameterId::oscillatorBWavetable, "osc_b_wavetable", 0.0f, 11.0f, 2.0f, ParameterCurve::linear, "table" },
    ParameterDefinition { ParameterId::oscillatorAWavetablePosition, "osc_a_position", 0.0f, 1.0f, 1.0f, ParameterCurve::linear, "" },
    ParameterDefinition { ParameterId::oscillatorBWavetablePosition, "osc_b_position", 0.0f, 1.0f, 1.0f, ParameterCurve::linear, "" },
    ParameterDefinition { ParameterId::oscillatorALevel, "osc_a_level", 0.0f, 1.0f, 0.8f, ParameterCurve::linear, "" },
    ParameterDefinition { ParameterId::oscillatorBLevel, "osc_b_level", 0.0f, 1.0f, 0.0f, ParameterCurve::linear, "" },
    ParameterDefinition { ParameterId::oscillatorAOctave, "osc_a_octave", -4.0f, 4.0f, 0.0f, ParameterCurve::linear, "oct" },
    ParameterDefinition { ParameterId::oscillatorBOctave, "osc_b_octave", -4.0f, 4.0f, 0.0f, ParameterCurve::linear, "oct" },
    ParameterDefinition { ParameterId::oscillatorASemitone, "osc_a_semitone", -12.0f, 12.0f, 0.0f, ParameterCurve::linear, "st" },
    ParameterDefinition { ParameterId::oscillatorBSemitone, "osc_b_semitone", -12.0f, 12.0f, 0.0f, ParameterCurve::linear, "st" },
    ParameterDefinition { ParameterId::oscillatorAUnison, "osc_a_unison", 1.0f, 16.0f, 1.0f, ParameterCurve::linear, "voices" },
    ParameterDefinition { ParameterId::oscillatorBUnison, "osc_b_unison", 1.0f, 16.0f, 1.0f, ParameterCurve::linear, "voices" },
    ParameterDefinition { ParameterId::oscillatorADetune, "osc_a_detune", 0.0f, 1.0f, 0.18f, ParameterCurve::linear, "" },
    ParameterDefinition { ParameterId::oscillatorBDetune, "osc_b_detune", 0.0f, 1.0f, 0.27f, ParameterCurve::linear, "" },
    ParameterDefinition { ParameterId::subEnabled, "sub_enabled", 0.0f, 1.0f, 0.0f, ParameterCurve::linear, "" },
    ParameterDefinition { ParameterId::subWaveform, "sub_waveform", 0.0f, 5.0f, 0.0f, ParameterCurve::linear, "wave" },
    ParameterDefinition { ParameterId::subOctave, "sub_octave", -4.0f, 2.0f, -1.0f, ParameterCurve::linear, "oct" },
    ParameterDefinition { ParameterId::subPan, "sub_pan", -1.0f, 1.0f, 0.0f, ParameterCurve::linear, "" },
    ParameterDefinition { ParameterId::subLevel, "sub_level", 0.0f, 1.0f, 0.2f, ParameterCurve::linear, "" },
    ParameterDefinition { ParameterId::noiseEnabled, "noise_enabled", 0.0f, 1.0f, 0.0f, ParameterCurve::linear, "" },
    ParameterDefinition { ParameterId::noiseType, "noise_type", 0.0f, 7.0f, 0.0f, ParameterCurve::linear, "texture" },
    ParameterDefinition { ParameterId::noisePhase, "noise_phase", 0.0f, 1.0f, 0.42f, ParameterCurve::linear, "" },
    ParameterDefinition { ParameterId::noiseRandom, "noise_random", 0.0f, 1.0f, 0.56f, ParameterCurve::linear, "" },
    ParameterDefinition { ParameterId::noisePitch, "noise_pitch", -24.0f, 24.0f, 0.0f, ParameterCurve::linear, "st" },
    ParameterDefinition { ParameterId::noisePan, "noise_pan", -1.0f, 1.0f, 0.0f, ParameterCurve::linear, "" },
    ParameterDefinition { ParameterId::noiseLevel, "noise_level", 0.0f, 1.0f, 0.08f, ParameterCurve::linear, "" },
    ParameterDefinition { ParameterId::filterEnabled, "filter_enabled", 0.0f, 1.0f, 0.0f, ParameterCurve::linear, "" },
    ParameterDefinition { ParameterId::filterType, "filter_type", 0.0f, 5.0f, 0.0f, ParameterCurve::linear, "shape" },
    ParameterDefinition { ParameterId::filterCutoff, "filter_cutoff", 20.0f, 20000.0f, 12400.0f, ParameterCurve::logarithmic, "Hz" },
    ParameterDefinition { ParameterId::filterResonance, "filter_resonance", 0.0f, 1.0f, 0.24f, ParameterCurve::linear, "" },
    ParameterDefinition { ParameterId::filterPan, "filter_pan", -1.0f, 1.0f, 0.0f, ParameterCurve::linear, "" },
    ParameterDefinition { ParameterId::filterDrive, "filter_drive", 0.0f, 1.0f, 0.08f, ParameterCurve::linear, "" },
    ParameterDefinition { ParameterId::filterBody, "filter_fat", 0.0f, 1.0f, 0.12f, ParameterCurve::linear, "" },
    ParameterDefinition { ParameterId::filterMix, "filter_mix", 0.0f, 1.0f, 1.0f, ParameterCurve::linear, "" },
    ParameterDefinition { ParameterId::filterRouteA, "filter_route_a", 0.0f, 1.0f, 1.0f, ParameterCurve::linear, "" },
    ParameterDefinition { ParameterId::filterRouteB, "filter_route_b", 0.0f, 1.0f, 1.0f, ParameterCurve::linear, "" },
    ParameterDefinition { ParameterId::filterRouteNoise, "filter_route_noise", 0.0f, 1.0f, 0.0f, ParameterCurve::linear, "" },
    ParameterDefinition { ParameterId::filterRouteSub, "filter_route_sub", 0.0f, 1.0f, 1.0f, ParameterCurve::linear, "" },
    ParameterDefinition { ParameterId::amplitudeAttack, "amp_attack", 0.0005f, 30.0f, 0.0005f, ParameterCurve::logarithmic, "s" },
    ParameterDefinition { ParameterId::amplitudeDecay, "amp_decay", 0.001f, 30.0f, 1.0f, ParameterCurve::logarithmic, "s" },
    ParameterDefinition { ParameterId::amplitudeSustain, "amp_sustain", 0.0f, 1.0f, 1.0f, ParameterCurve::linear, "" },
    ParameterDefinition { ParameterId::amplitudeRelease, "amp_release", 0.001f, 30.0f, 0.015f, ParameterCurve::logarithmic, "s" },
    ParameterDefinition { ParameterId::lfoOneRate, "lfo_1_rate", 0.01f, 50.0f, 2.0f, ParameterCurve::logarithmic, "Hz" },
    ParameterDefinition { ParameterId::macroOne, "macro_1", 0.0f, 1.0f, 0.0f, ParameterCurve::linear, "" },
    ParameterDefinition { ParameterId::outputGain, "output_gain", -48.0f, 6.0f, -6.0f, ParameterCurve::linear, "dB" },
};

constexpr const ParameterDefinition* findParameter(std::string_view stableId)
{
    for (const auto& definition : parameterDefinitions)
        if (definition.stableId == stableId)
            return &definition;
    return nullptr;
}
} // namespace siren
