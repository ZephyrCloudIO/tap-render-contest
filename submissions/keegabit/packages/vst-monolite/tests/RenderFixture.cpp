#include "MonoliteEngine.h"

#include <array>
#include <cstdint>
#include <fstream>
#include <iostream>
#include <string>
#include <vector>

int main(int argc, char** argv) {
    if (argc != 2) {
        std::cerr << "Usage: MonoliteRender <output-f32le>\n";
        return 2;
    }

    constexpr int sampleRate = 48000;
    constexpr int sampleCount = sampleRate * 2;
    monolite::MonoliteEngine engine;
    engine.prepare(sampleRate, 128, 2);
    const std::array events {
        monolite::NoteEvent { monolite::NoteEventType::noteOn, 1, 60, 0.8f, 0 },
        monolite::NoteEvent { monolite::NoteEventType::noteOn, 2, 64, 0.7f, sampleRate / 2 },
        monolite::NoteEvent { monolite::NoteEventType::noteOff, 1, 60, 0.0f, sampleRate },
        monolite::NoteEvent { monolite::NoteEventType::noteOff, 2, 64, 0.0f, sampleRate + sampleRate / 2 },
    };
    std::vector<float> left(sampleCount);
    std::vector<float> right(sampleCount);
    float* outputs[] { left.data(), right.data() };
    engine.process(outputs, 2, sampleCount, events);

    std::ofstream output(argv[1], std::ios::binary);
    if (!output) return 1;
    for (auto index = 0; index < sampleCount; ++index) {
        output.write(reinterpret_cast<const char*>(&left[static_cast<std::size_t>(index)]), sizeof(float));
        output.write(reinterpret_cast<const char*>(&right[static_cast<std::size_t>(index)]), sizeof(float));
    }
    return output ? 0 : 1;
}
