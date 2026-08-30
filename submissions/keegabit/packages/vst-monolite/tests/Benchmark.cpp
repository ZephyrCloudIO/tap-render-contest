#include "MonoliteEngine.h"

#include <algorithm>
#include <array>
#include <chrono>
#include <cmath>
#include <iostream>
#include <vector>

int main() {
    constexpr int sampleRate = 48000;
    constexpr int blockSize = 128;
    constexpr int renderedSeconds = 120;
    constexpr int chordVoices = 16;

    monolite::MonoliteEngine engine;
    engine.prepare(sampleRate, blockSize, 2);
    std::vector<float> left(blockSize);
    std::vector<float> right(blockSize);
    float* outputs[] { left.data(), right.data() };
    double checksum = 0.0;

    const auto startedAt = std::chrono::steady_clock::now();
    for (int frame = 0; frame < sampleRate * renderedSeconds; frame += blockSize) {
        std::array<monolite::NoteEvent, chordVoices * 2> events {};
        std::size_t eventCount = 0;
        if (frame % (sampleRate / 2) < blockSize) {
            const auto chord = frame / (sampleRate / 2);
            for (int voice = 0; voice < chordVoices; ++voice) {
                const auto noteId = static_cast<std::uint64_t>(chord * chordVoices + voice + 1);
                events[eventCount++] = {
                    monolite::NoteEventType::noteOn,
                    noteId,
                    36 + (voice % 12) + (chord % 3) * 5,
                    0.6f,
                    0,
                };
                if (chord > 0) {
                    events[eventCount++] = {
                        monolite::NoteEventType::noteOff,
                        noteId - chordVoices,
                        0,
                        0.0f,
                        0,
                    };
                }
            }
        }
        const auto count = std::min(blockSize, sampleRate * renderedSeconds - frame);
        engine.process(outputs, 2, count, std::span(events.data(), eventCount));
        for (auto index = 0; index < count; ++index) checksum += std::abs(left[static_cast<std::size_t>(index)]);
    }
    const auto elapsed = std::chrono::duration<double>(std::chrono::steady_clock::now() - startedAt).count();
    std::cout << "rendered_seconds=" << renderedSeconds << '\n'
              << "wall_seconds=" << elapsed << '\n'
              << "realtime_factor=" << elapsed / renderedSeconds << '\n'
              << "audio_seconds_per_wall_second=" << renderedSeconds / elapsed << '\n'
              << "checksum=" << checksum << '\n';
    return std::isfinite(checksum) && checksum > 0.0 ? 0 : 1;
}
