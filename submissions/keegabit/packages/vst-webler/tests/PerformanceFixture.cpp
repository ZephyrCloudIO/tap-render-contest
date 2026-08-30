#include "SynthEngine.h"

#include <algorithm>
#include <array>
#include <chrono>
#include <iomanip>
#include <iostream>
#include <span>

namespace {
constexpr int sampleRate = 48000;
constexpr int blockSize = 128;
constexpr int quantumCount = 100;
constexpr int runCount = 9;

std::size_t parameter(std::string_view id) {
    return webler::parameterIndex(id);
}

void setPerformancePatch(webler::SynthEngine& engine) {
    engine.setParameter(parameter("master.volume"), -6.0f);
    engine.setParameter(parameter("master.polyphony"), 1.0f);
    engine.setParameter(parameter("dco.sawEnabled"), 1.0f);
    engine.setParameter(parameter("dco.pulseEnabled"), 1.0f);
    engine.setParameter(parameter("dco.subEnabled"), 1.0f);
    engine.setParameter(parameter("dco.subLevel"), 0.4f);
    engine.setParameter(parameter("dco.noiseLevel"), 0.05f);
    engine.setParameter(parameter("dco.pitchMod"), 0.08f);
    engine.setParameter(parameter("dco.pwmSource"), 1.0f);
    engine.setParameter(parameter("dco.pulseWidth"), 0.42f);
    engine.setParameter(parameter("dco.pwmAmount"), 0.24f);
    engine.setParameter(parameter("hpf.cutoff"), 72.0f);
    engine.setParameter(parameter("vcf.cutoff"), 5400.0f);
    engine.setParameter(parameter("vcf.resonance"), 0.35f);
    engine.setParameter(parameter("vcf.envelopeAmount"), 0.35f);
    engine.setParameter(parameter("vcf.lfoAmount"), 0.2f);
    engine.setParameter(parameter("vcf.keyboardTracking"), 0.3f);
    engine.setParameter(parameter("env.attack"), 0.001f);
    engine.setParameter(parameter("env.decay"), 0.05f);
    engine.setParameter(parameter("env.sustain"), 0.8f);
    engine.setParameter(parameter("env.release"), 0.2f);
    engine.setParameter(parameter("chorus.mode"), 3.0f);
    engine.setParameter(parameter("chorus.noise"), 0.04f);
    engine.setParameter(parameter("chorus.noiseGate"), 1.0f);
}

void processQuanta(
    webler::SynthEngine& engine,
    float* const* outputs,
    int quanta,
    double& beatPosition) {
    for (int quantum = 0; quantum < quanta; ++quantum) {
        engine.process(outputs, 2, blockSize, {}, {}, { 120.0, beatPosition, true });
        beatPosition += static_cast<double>(blockSize) / sampleRate * 2.0;
    }
}
} // namespace

int main() {
    webler::SynthEngine engine;
    engine.prepare(sampleRate, blockSize, 2);
    setPerformancePatch(engine);

    std::array<float, blockSize> left {};
    std::array<float, blockSize> right {};
    float* outputs[] { left.data(), right.data() };
    std::array<webler::NoteEvent, 16> notes {};
    for (std::size_t index = 0; index < notes.size(); ++index) {
        notes[index] = {
            webler::NoteEventType::noteOn,
            index + 1,
            36 + static_cast<int>(index),
            0.96f - static_cast<float>(index) * 0.02f,
            0,
        };
    }
    double beatPosition = 0.0;
    engine.process(outputs, 2, blockSize, notes, {}, { 120.0, beatPosition, true });
    beatPosition += static_cast<double>(blockSize) / sampleRate * 2.0;
    processQuanta(engine, outputs, 20, beatPosition);

    std::array<double, runCount> elapsedMilliseconds {};
    double checksum = 0.0;
    for (auto& elapsed : elapsedMilliseconds) {
        const auto startedAt = std::chrono::steady_clock::now();
        processQuanta(engine, outputs, quantumCount, beatPosition);
        const auto finishedAt = std::chrono::steady_clock::now();
        elapsed = std::chrono::duration<double, std::milli>(finishedAt - startedAt).count();
        checksum += left[0] + right[blockSize - 1];
    }
    std::ranges::sort(elapsedMilliseconds);
    std::cout << std::fixed << std::setprecision(4)
              << "Webler 100 sixteen-voice stereo quanta median: "
              << elapsedMilliseconds[runCount / 2] << " ms\n"
              << "Samples:";
    for (const auto elapsed : elapsedMilliseconds) std::cout << ' ' << elapsed;
    std::cout << "\nChecksum: " << checksum << '\n';
    return 0;
}
