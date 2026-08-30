#include "SynthEngine.h"

#include <algorithm>
#include <array>
#include <cstdint>
#include <fstream>
#include <iostream>
#include <string>

int main(int argc, char** argv) {
    const std::string outputPath = argc > 1 ? argv[1] : "native-render.f32";
    const auto sampleRate = argc > 2 ? std::stoi(argv[2]) : 48000;
    const auto blockSize = argc > 3 ? std::stoi(argv[3]) : 128;
    if (sampleRate < 8000 || sampleRate > 384000 || blockSize < 1 || blockSize > 1024) return 4;
    const auto totalSamples = sampleRate * 4;
    webler::SynthEngine engine;
    engine.prepare(sampleRate, blockSize, 2);
    engine.setParameter(webler::parameterIndex("chorus.mode"), 3.0f);
    engine.setParameter(webler::parameterIndex("dco.noiseLevel"), 0.05f);
    engine.setParameter(webler::parameterIndex("vcf.cutoff"), 5400.0f);

    std::ofstream stream(outputPath, std::ios::binary);
    if (!stream) return 2;
    std::array<float, 1024> left {};
    std::array<float, 1024> right {};
    float* outputs[] { left.data(), right.data() };
    for (int frame = 0; frame < totalSamples; frame += blockSize) {
        const auto samples = std::min(blockSize, totalSamples - frame);
        std::array<webler::NoteEvent, 4> events {};
        std::size_t count = 0;
        const auto appendEvent = [&](
                                     int eventFrame,
                                     webler::NoteEventType type,
                                     std::uint64_t noteId,
                                     int midiNote,
                                     float velocity) {
            if (eventFrame < frame || eventFrame >= frame + samples) return;
            events[count++] = { type, noteId, midiNote, velocity, eventFrame - frame };
        };
        appendEvent(0, webler::NoteEventType::noteOn, 1, 48, 0.8f);
        appendEvent(sampleRate, webler::NoteEventType::noteOn, 2, 55, 0.72f);
        appendEvent(sampleRate * 2, webler::NoteEventType::noteOff, 1, 48, 0.0f);
        appendEvent(sampleRate * 3, webler::NoteEventType::noteOff, 2, 55, 0.0f);
        engine.process(
            outputs,
            2,
            samples,
            std::span(events.data(), count),
            {},
            { 120.0, static_cast<double>(frame) / sampleRate * 2.0, true });
        for (int sample = 0; sample < samples; ++sample) {
            stream.write(reinterpret_cast<const char*>(&left[static_cast<std::size_t>(sample)]), sizeof(float));
            stream.write(reinterpret_cast<const char*>(&right[static_cast<std::size_t>(sample)]), sizeof(float));
        }
    }
    std::cout << outputPath << '\n';
    return stream ? 0 : 3;
}
