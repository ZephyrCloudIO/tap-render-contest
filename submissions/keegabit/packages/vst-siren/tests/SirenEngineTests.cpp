#include "SirenEngine.h"

#include <algorithm>
#include <array>
#include <cmath>
#include <vector>

namespace
{
bool isSilent(std::span<const float> samples, float tolerance = 1.0e-7f)
{
    return std::all_of(samples.begin(), samples.end(), [tolerance](float sample) {
        return std::abs(sample) <= tolerance;
    });
}

bool hasSignal(std::span<const float> samples, float threshold = 1.0e-4f)
{
    return std::any_of(samples.begin(), samples.end(), [threshold](float sample) {
        return std::abs(sample) > threshold;
    });
}

float energy(std::span<const float> samples)
{
    auto total = 0.0f;
    for (const auto sample : samples)
        total += sample * sample;
    return total;
}

bool testSilenceAndSampleAccurateNoteOn()
{
    siren::SirenEngine engine;
    engine.prepare(48000.0, 256, 2);
    std::array<float, 256> left {};
    std::array<float, 256> right {};

    engine.process(left.data(), right.data(), static_cast<std::uint32_t>(left.size()), {});
    if (!isSilent(left) || !isSilent(right))
        return false;

    const std::array events { siren::NoteEvent { siren::NoteEventType::noteOn, 64, 69, 1.0f } };
    engine.process(left.data(), right.data(), static_cast<std::uint32_t>(left.size()), events);
    return isSilent(std::span(left).first(64)) && hasSignal(std::span(left).subspan(64)) && left == right;
}

bool testReleaseTailEnds()
{
    siren::SirenEngine engine;
    engine.prepare(48000.0, 480, 2);
    siren::SynthParameters parameters;
    parameters.attackSeconds = 0.001f;
    parameters.releaseSeconds = 0.005f;
    engine.setParameters(parameters);

    std::array<float, 480> left {};
    std::array<float, 480> right {};
    const std::array noteOn { siren::NoteEvent { siren::NoteEventType::noteOn, 0, 60, 1.0f } };
    engine.process(left.data(), right.data(), static_cast<std::uint32_t>(left.size()), noteOn);
    if (!hasSignal(left) || engine.activeVoiceCount() != 1)
        return false;

    const std::array noteOff { siren::NoteEvent { siren::NoteEventType::noteOff, 0, 60, 0.0f } };
    engine.process(left.data(), right.data(), static_cast<std::uint32_t>(left.size()), noteOff);
    return engine.activeVoiceCount() == 0 && isSilent(std::span(left).last(200));
}

bool testVoiceLimitAndStealing()
{
    siren::SirenEngine engine;
    engine.prepare(44100.0, 64, 1);
    std::array<float, 64> mono {};
    std::array<siren::NoteEvent, 20> events {};
    for (std::size_t index = 0; index < events.size(); ++index)
        events[index] = { siren::NoteEventType::noteOn, 0, static_cast<std::uint8_t>(48 + index), 0.8f };
    engine.process(mono.data(), nullptr, static_cast<std::uint32_t>(mono.size()), events);
    return engine.activeVoiceCount() == siren::maximumVoiceCount && hasSignal(mono);
}

bool testSupportedSampleRatesAndBlockSizes()
{
    for (const auto sampleRate : { 44100.0, 48000.0, 96000.0 })
    {
        for (const auto blockSize : { 1u, 17u, 128u, 511u })
        {
            siren::SirenEngine engine;
            engine.prepare(sampleRate, blockSize, 2);
            std::vector<float> left(blockSize);
            std::vector<float> right(blockSize);
            const std::array events { siren::NoteEvent { siren::NoteEventType::noteOn, 0, 72, 1.0f } };
            engine.process(left.data(), right.data(), blockSize, events);
            if (!std::all_of(left.begin(), left.end(), [](float sample) { return std::isfinite(sample); }))
                return false;
        }
    }
    return true;
}

bool testDeterministicRender()
{
    siren::SirenEngine first;
    siren::SirenEngine second;
    first.prepare(48000.0, 256, 2);
    second.prepare(48000.0, 256, 2);

    std::array<float, 256> firstLeft {};
    std::array<float, 256> firstRight {};
    std::array<float, 256> secondLeft {};
    std::array<float, 256> secondRight {};
    const std::array events {
        siren::NoteEvent { siren::NoteEventType::noteOn, 0, 60, 0.9f },
        siren::NoteEvent { siren::NoteEventType::noteOn, 23, 67, 0.7f },
        siren::NoteEvent { siren::NoteEventType::noteOff, 181, 60, 0.0f },
    };

    first.process(firstLeft.data(), firstRight.data(), 256, events);
    second.process(secondLeft.data(), secondRight.data(), 256, events);
    return firstLeft == secondLeft && firstRight == secondRight;
}

bool testUnisonAndDetuneChangeTheRender()
{
    siren::SirenEngine singleVoice;
    siren::SirenEngine unison;
    singleVoice.prepare(48000.0, 512, 2);
    unison.prepare(48000.0, 512, 2);

    siren::SynthParameters singleParameters;
    singleParameters.oscillatorAUnison = 1.0f;
    singleParameters.oscillatorADetune = 0.0f;
    siren::SynthParameters unisonParameters = singleParameters;
    unisonParameters.oscillatorAUnison = 7.0f;
    unisonParameters.oscillatorADetune = 0.72f;
    singleVoice.setParameters(singleParameters);
    unison.setParameters(unisonParameters);

    std::array<float, 512> singleLeft {};
    std::array<float, 512> singleRight {};
    std::array<float, 512> unisonLeft {};
    std::array<float, 512> unisonRight {};
    const std::array events { siren::NoteEvent { siren::NoteEventType::noteOn, 0, 60, 0.9f } };
    singleVoice.process(singleLeft.data(), singleRight.data(), 512, events);
    unison.process(unisonLeft.data(), unisonRight.data(), 512, events);

    return hasSignal(singleLeft) && hasSignal(unisonLeft) && singleLeft != unisonLeft
        && std::all_of(unisonLeft.begin(), unisonLeft.end(), [](float sample) {
               return std::isfinite(sample);
           });
}

bool testOctaveAndSemitoneTuningAreEquivalent()
{
    siren::SirenEngine octave;
    siren::SirenEngine semitone;
    octave.prepare(48000.0, 512, 2);
    semitone.prepare(48000.0, 512, 2);

    siren::SynthParameters octaveParameters;
    octaveParameters.filterEnabled = 0.0f;
    octaveParameters.oscillatorBEnabled = 0.0f;
    octaveParameters.oscillatorAOctave = 1.0f;
    octaveParameters.oscillatorASemitone = 0.0f;
    siren::SynthParameters semitoneParameters = octaveParameters;
    semitoneParameters.oscillatorAOctave = 0.0f;
    semitoneParameters.oscillatorASemitone = 12.0f;
    octave.setParameters(octaveParameters);
    semitone.setParameters(semitoneParameters);

    std::array<float, 512> octaveLeft {};
    std::array<float, 512> octaveRight {};
    std::array<float, 512> semitoneLeft {};
    std::array<float, 512> semitoneRight {};
    const std::array events { siren::NoteEvent { siren::NoteEventType::noteOn, 0, 60, 0.9f } };
    octave.process(octaveLeft.data(), octaveRight.data(), 512, events);
    semitone.process(semitoneLeft.data(), semitoneRight.data(), 512, events);

    return hasSignal(octaveLeft) && octaveLeft == semitoneLeft && octaveRight == semitoneRight;
}

bool testDisabledOscillatorsAreSilent()
{
    siren::SirenEngine engine;
    engine.prepare(48000.0, 512, 2);
    siren::SynthParameters parameters;
    parameters.oscillatorAEnabled = 0.0f;
    parameters.oscillatorBEnabled = 0.0f;
    parameters.oscillatorALevel = 1.0f;
    parameters.oscillatorBLevel = 1.0f;
    parameters.subEnabled = 0.0f;
    parameters.noiseEnabled = 0.0f;
    engine.setParameters(parameters);

    std::array<float, 512> left {};
    std::array<float, 512> right {};
    const std::array events { siren::NoteEvent { siren::NoteEventType::noteOn, 0, 60, 1.0f } };
    engine.process(left.data(), right.data(), 512, events);
    return isSilent(left) && isSilent(right) && engine.activeVoiceCount() == 1;
}

bool testDisabledOscillatorCannotAffectTheMix()
{
    siren::SirenEngine first;
    siren::SirenEngine second;
    first.prepare(48000.0, 512, 2);
    second.prepare(48000.0, 512, 2);

    siren::SynthParameters firstParameters;
    firstParameters.oscillatorAEnabled = 0.0f;
    firstParameters.oscillatorBEnabled = 1.0f;
    firstParameters.oscillatorBLevel = 0.8f;
    firstParameters.subEnabled = 0.0f;
    firstParameters.noiseEnabled = 0.0f;
    siren::SynthParameters secondParameters = firstParameters;
    secondParameters.oscillatorAPosition = 1.0f;
    secondParameters.oscillatorALevel = 1.0f;
    secondParameters.oscillatorAUnison = 16.0f;
    secondParameters.oscillatorADetune = 1.0f;
    first.setParameters(firstParameters);
    second.setParameters(secondParameters);

    std::array<float, 512> firstLeft {};
    std::array<float, 512> firstRight {};
    std::array<float, 512> secondLeft {};
    std::array<float, 512> secondRight {};
    const std::array events { siren::NoteEvent { siren::NoteEventType::noteOn, 0, 64, 0.9f } };
    first.process(firstLeft.data(), firstRight.data(), 512, events);
    second.process(secondLeft.data(), secondRight.data(), 512, events);
    return hasSignal(firstLeft) && firstLeft == secondLeft && firstRight == secondRight;
}

bool testFilterChangesTheRender()
{
    siren::SirenEngine dry;
    siren::SirenEngine filtered;
    dry.prepare(48000.0, 2048, 2);
    filtered.prepare(48000.0, 2048, 2);

    siren::SynthParameters dryParameters;
    dryParameters.filterEnabled = 0.0f;
    siren::SynthParameters filteredParameters = dryParameters;
    filteredParameters.filterEnabled = 1.0f;
    filteredParameters.filterCutoff = 180.0f;
    filteredParameters.filterResonance = 0.0f;
    filteredParameters.filterDrive = 0.0f;
    filteredParameters.filterBody = 0.0f;
    filteredParameters.filterMix = 1.0f;
    filteredParameters.filterRouteA = 1.0f;
    filteredParameters.filterRouteB = 1.0f;
    dry.setParameters(dryParameters);
    filtered.setParameters(filteredParameters);

    std::array<float, 2048> dryLeft {};
    std::array<float, 2048> dryRight {};
    std::array<float, 2048> filteredLeft {};
    std::array<float, 2048> filteredRight {};
    const std::array events { siren::NoteEvent { siren::NoteEventType::noteOn, 0, 84, 1.0f } };
    dry.process(dryLeft.data(), dryRight.data(), 2048, events);
    filtered.process(filteredLeft.data(), filteredRight.data(), 2048, events);

    return hasSignal(filteredLeft) && dryLeft != filteredLeft
        && energy(filteredLeft) < energy(dryLeft) * 0.35f
        && std::all_of(filteredLeft.begin(), filteredLeft.end(), [](float sample) {
               return std::isfinite(sample);
           });
}

bool testFilterBypassAndZeroMixAreExact()
{
    siren::SirenEngine bypassed;
    siren::SirenEngine zeroMix;
    bypassed.prepare(48000.0, 512, 2);
    zeroMix.prepare(48000.0, 512, 2);

    siren::SynthParameters bypassedParameters;
    bypassedParameters.filterEnabled = 0.0f;
    bypassedParameters.subEnabled = 0.0f;
    bypassedParameters.noiseEnabled = 0.0f;
    bypassedParameters.filterCutoff = 20.0f;
    bypassedParameters.filterResonance = 1.0f;
    bypassedParameters.filterDrive = 1.0f;
    siren::SynthParameters zeroMixParameters = bypassedParameters;
    zeroMixParameters.filterEnabled = 1.0f;
    zeroMixParameters.filterMix = 0.0f;
    bypassed.setParameters(bypassedParameters);
    zeroMix.setParameters(zeroMixParameters);

    std::array<float, 512> bypassedLeft {};
    std::array<float, 512> bypassedRight {};
    std::array<float, 512> zeroMixLeft {};
    std::array<float, 512> zeroMixRight {};
    const std::array events { siren::NoteEvent { siren::NoteEventType::noteOn, 0, 60, 0.8f } };
    bypassed.process(bypassedLeft.data(), bypassedRight.data(), 512, events);
    zeroMix.process(zeroMixLeft.data(), zeroMixRight.data(), 512, events);
    return bypassedLeft == zeroMixLeft && bypassedRight == zeroMixRight;
}

bool testFilterPanMovesWetSignal()
{
    siren::SirenEngine engine;
    engine.prepare(48000.0, 1024, 2);
    siren::SynthParameters parameters;
    parameters.filterEnabled = 1.0f;
    parameters.filterCutoff = 4000.0f;
    parameters.filterMix = 1.0f;
    parameters.filterPan = -1.0f;
    engine.setParameters(parameters);

    std::array<float, 1024> left {};
    std::array<float, 1024> right {};
    const std::array events { siren::NoteEvent { siren::NoteEventType::noteOn, 0, 69, 1.0f } };
    engine.process(left.data(), right.data(), 1024, events);
    return hasSignal(left) && energy(left) > energy(right) * 100.0f;
}

bool testWavetableSelectionChangesTheRender()
{
    siren::SirenEngine foundation;
    siren::SirenEngine spectral;
    foundation.prepare(48000.0, 1024, 2);
    spectral.prepare(48000.0, 1024, 2);

    siren::SynthParameters foundationParameters;
    foundationParameters.filterEnabled = 0.0f;
    foundationParameters.oscillatorAWavetable = 0.0f;
    foundationParameters.oscillatorAPosition = 0.62f;
    siren::SynthParameters spectralParameters = foundationParameters;
    spectralParameters.oscillatorAWavetable = 9.0f;
    foundation.setParameters(foundationParameters);
    spectral.setParameters(spectralParameters);

    std::array<float, 1024> foundationLeft {};
    std::array<float, 1024> foundationRight {};
    std::array<float, 1024> spectralLeft {};
    std::array<float, 1024> spectralRight {};
    const std::array events { siren::NoteEvent { siren::NoteEventType::noteOn, 0, 57, 0.9f } };
    foundation.process(foundationLeft.data(), foundationRight.data(), 1024, events);
    spectral.process(spectralLeft.data(), spectralRight.data(), 1024, events);
    return hasSignal(foundationLeft) && hasSignal(spectralLeft) && foundationLeft != spectralLeft;
}

bool testSubOscillatorRendersAndPans()
{
    siren::SirenEngine enabled;
    siren::SirenEngine disabled;
    enabled.prepare(48000.0, 1024, 2);
    disabled.prepare(48000.0, 1024, 2);

    siren::SynthParameters parameters;
    parameters.oscillatorAEnabled = 0.0f;
    parameters.oscillatorBEnabled = 0.0f;
    parameters.noiseEnabled = 0.0f;
    parameters.filterEnabled = 0.0f;
    parameters.subEnabled = 1.0f;
    parameters.subLevel = 1.0f;
    parameters.subOctave = -1.0f;
    parameters.subPan = -1.0f;
    enabled.setParameters(parameters);
    parameters.subEnabled = 0.0f;
    disabled.setParameters(parameters);

    std::array<float, 1024> enabledLeft {};
    std::array<float, 1024> enabledRight {};
    std::array<float, 1024> disabledLeft {};
    std::array<float, 1024> disabledRight {};
    const std::array events { siren::NoteEvent { siren::NoteEventType::noteOn, 0, 60, 1.0f } };
    enabled.process(enabledLeft.data(), enabledRight.data(), 1024, events);
    disabled.process(disabledLeft.data(), disabledRight.data(), 1024, events);

    return hasSignal(enabledLeft) && isSilent(enabledRight) && isSilent(disabledLeft)
        && isSilent(disabledRight);
}

bool testNoiseTextureIsDeterministicAndPitched()
{
    siren::SirenEngine first;
    siren::SirenEngine second;
    siren::SirenEngine pitched;
    first.prepare(48000.0, 1024, 2);
    second.prepare(48000.0, 1024, 2);
    pitched.prepare(48000.0, 1024, 2);

    siren::SynthParameters parameters;
    parameters.oscillatorAEnabled = 0.0f;
    parameters.oscillatorBEnabled = 0.0f;
    parameters.subEnabled = 0.0f;
    parameters.filterEnabled = 0.0f;
    parameters.noiseEnabled = 1.0f;
    parameters.noiseLevel = 1.0f;
    parameters.noisePhase = 0.31f;
    parameters.noiseRandom = 0.67f;
    first.setParameters(parameters);
    second.setParameters(parameters);
    parameters.noisePitch = 12.0f;
    pitched.setParameters(parameters);

    std::array<float, 1024> firstLeft {};
    std::array<float, 1024> firstRight {};
    std::array<float, 1024> secondLeft {};
    std::array<float, 1024> secondRight {};
    std::array<float, 1024> pitchedLeft {};
    std::array<float, 1024> pitchedRight {};
    const std::array events { siren::NoteEvent { siren::NoteEventType::noteOn, 0, 64, 0.9f } };
    first.process(firstLeft.data(), firstRight.data(), 1024, events);
    second.process(secondLeft.data(), secondRight.data(), 1024, events);
    pitched.process(pitchedLeft.data(), pitchedRight.data(), 1024, events);

    return hasSignal(firstLeft) && firstLeft == secondLeft && firstRight == secondRight
        && firstLeft != pitchedLeft;
}

bool testSubAndNoiseCanRouteThroughFilter()
{
    siren::SirenEngine direct;
    siren::SirenEngine filtered;
    direct.prepare(48000.0, 2048, 2);
    filtered.prepare(48000.0, 2048, 2);

    siren::SynthParameters directParameters;
    directParameters.oscillatorAEnabled = 0.0f;
    directParameters.oscillatorBEnabled = 0.0f;
    directParameters.subEnabled = 1.0f;
    directParameters.noiseEnabled = 1.0f;
    directParameters.subLevel = 0.8f;
    directParameters.noiseLevel = 0.5f;
    directParameters.filterEnabled = 0.0f;
    siren::SynthParameters filteredParameters = directParameters;
    filteredParameters.filterEnabled = 1.0f;
    filteredParameters.filterRouteSub = 1.0f;
    filteredParameters.filterRouteNoise = 1.0f;
    filteredParameters.filterCutoff = 80.0f;
    filteredParameters.filterResonance = 0.0f;
    filteredParameters.filterDrive = 0.0f;
    filteredParameters.filterBody = 0.0f;
    filteredParameters.filterMix = 1.0f;
    direct.setParameters(directParameters);
    filtered.setParameters(filteredParameters);

    std::array<float, 2048> directLeft {};
    std::array<float, 2048> directRight {};
    std::array<float, 2048> filteredLeft {};
    std::array<float, 2048> filteredRight {};
    const std::array events { siren::NoteEvent { siren::NoteEventType::noteOn, 0, 72, 1.0f } };
    direct.process(directLeft.data(), directRight.data(), 2048, events);
    filtered.process(filteredLeft.data(), filteredRight.data(), 2048, events);

    return hasSignal(directLeft) && hasSignal(filteredLeft) && directLeft != filteredLeft
        && energy(filteredLeft) < energy(directLeft) * 0.45f;
}

bool testSubWaveformSelectionChangesTheRender()
{
    siren::SirenEngine sine;
    siren::SirenEngine square;
    sine.prepare(48000.0, 1024, 2);
    square.prepare(48000.0, 1024, 2);

    siren::SynthParameters parameters;
    parameters.oscillatorAEnabled = 0.0f;
    parameters.oscillatorBEnabled = 0.0f;
    parameters.noiseEnabled = 0.0f;
    parameters.filterEnabled = 0.0f;
    parameters.subEnabled = 1.0f;
    parameters.subLevel = 1.0f;
    parameters.subWaveform = 0.0f;
    sine.setParameters(parameters);
    parameters.subWaveform = 4.0f;
    square.setParameters(parameters);

    std::array<float, 1024> sineLeft {};
    std::array<float, 1024> sineRight {};
    std::array<float, 1024> squareLeft {};
    std::array<float, 1024> squareRight {};
    const std::array events { siren::NoteEvent { siren::NoteEventType::noteOn, 0, 48, 1.0f } };
    sine.process(sineLeft.data(), sineRight.data(), 1024, events);
    square.process(squareLeft.data(), squareRight.data(), 1024, events);
    return hasSignal(sineLeft) && hasSignal(squareLeft) && sineLeft != squareLeft;
}

bool testNoiseTypeSelectionChangesTheRender()
{
    siren::SirenEngine air;
    siren::SirenEngine bitSnow;
    air.prepare(48000.0, 1024, 2);
    bitSnow.prepare(48000.0, 1024, 2);

    siren::SynthParameters parameters;
    parameters.oscillatorAEnabled = 0.0f;
    parameters.oscillatorBEnabled = 0.0f;
    parameters.subEnabled = 0.0f;
    parameters.filterEnabled = 0.0f;
    parameters.noiseEnabled = 1.0f;
    parameters.noiseLevel = 1.0f;
    parameters.noiseRandom = 0.0f;
    parameters.noiseType = 0.0f;
    air.setParameters(parameters);
    parameters.noiseType = 6.0f;
    bitSnow.setParameters(parameters);

    std::array<float, 1024> airLeft {};
    std::array<float, 1024> airRight {};
    std::array<float, 1024> bitSnowLeft {};
    std::array<float, 1024> bitSnowRight {};
    const std::array events { siren::NoteEvent { siren::NoteEventType::noteOn, 0, 60, 1.0f } };
    air.process(airLeft.data(), airRight.data(), 1024, events);
    bitSnow.process(bitSnowLeft.data(), bitSnowRight.data(), 1024, events);
    return hasSignal(airLeft) && hasSignal(bitSnowLeft) && airLeft != bitSnowLeft;
}

bool testFilterTypeSelectionChangesTheRender()
{
    siren::SirenEngine lowPass;
    siren::SirenEngine highPass;
    lowPass.prepare(48000.0, 2048, 2);
    highPass.prepare(48000.0, 2048, 2);

    siren::SynthParameters parameters;
    parameters.oscillatorBEnabled = 0.0f;
    parameters.subEnabled = 0.0f;
    parameters.noiseEnabled = 0.0f;
    parameters.filterEnabled = 1.0f;
    parameters.filterCutoff = 1200.0f;
    parameters.filterResonance = 0.2f;
    parameters.filterMix = 1.0f;
    parameters.filterType = 1.0f;
    lowPass.setParameters(parameters);
    parameters.filterType = 3.0f;
    highPass.setParameters(parameters);

    std::array<float, 2048> lowPassLeft {};
    std::array<float, 2048> lowPassRight {};
    std::array<float, 2048> highPassLeft {};
    std::array<float, 2048> highPassRight {};
    const std::array events { siren::NoteEvent { siren::NoteEventType::noteOn, 0, 72, 1.0f } };
    lowPass.process(lowPassLeft.data(), lowPassRight.data(), 2048, events);
    highPass.process(highPassLeft.data(), highPassRight.data(), 2048, events);
    return hasSignal(lowPassLeft) && hasSignal(highPassLeft) && lowPassLeft != highPassLeft
        && std::all_of(highPassLeft.begin(), highPassLeft.end(), [](float sample) {
               return std::isfinite(sample);
           });
}
} // namespace

int main()
{
    if (!testSilenceAndSampleAccurateNoteOn())
        return 1;
    if (!testReleaseTailEnds())
        return 2;
    if (!testVoiceLimitAndStealing())
        return 3;
    if (!testSupportedSampleRatesAndBlockSizes())
        return 4;
    if (!testDeterministicRender())
        return 5;
    if (!testUnisonAndDetuneChangeTheRender())
        return 6;
    if (!testOctaveAndSemitoneTuningAreEquivalent())
        return 7;
    if (!testDisabledOscillatorsAreSilent())
        return 8;
    if (!testDisabledOscillatorCannotAffectTheMix())
        return 9;
    if (!testFilterChangesTheRender())
        return 10;
    if (!testFilterBypassAndZeroMixAreExact())
        return 11;
    if (!testFilterPanMovesWetSignal())
        return 12;
    if (!testWavetableSelectionChangesTheRender())
        return 13;
    if (!testSubOscillatorRendersAndPans())
        return 14;
    if (!testNoiseTextureIsDeterministicAndPitched())
        return 15;
    if (!testSubAndNoiseCanRouteThroughFilter())
        return 16;
    if (!testSubWaveformSelectionChangesTheRender())
        return 17;
    if (!testNoiseTypeSelectionChangesTheRender())
        return 18;
    if (!testFilterTypeSelectionChangesTheRender())
        return 19;
}
