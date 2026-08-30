#pragma once

#include <array>
#include <cstdint>
#include <span>

namespace monolite {

enum class Waveform : std::uint8_t { sine, square, sawtooth, triangle };
enum class NoteEventType : std::uint8_t { noteOn, noteOff, allNotesOff };

struct NoteEvent {
    NoteEventType type = NoteEventType::noteOn;
    std::uint64_t noteId = 0;
    int midiNote = 60;
    float velocity = 1.0f;
    int sampleOffset = 0;
};

struct Parameters {
    Waveform waveform = Waveform::sawtooth;
    float attackSeconds = 0.02f;
    float decaySeconds = 0.12f;
    float sustain = 0.65f;
    float releaseSeconds = 0.28f;
    float cutoffHz = 3400.0f;
    float resonanceQ = 1.2f;
    float outputGain = 0.3f;
};

struct State {
    static constexpr std::uint32_t currentSchemaVersion = 1;
    std::uint32_t schemaVersion = currentSchemaVersion;
    Parameters parameters {};
};

class MonoliteEngine final {
public:
    static constexpr int maximumVoices = 32;

    void prepare(double sampleRate, int maximumBlockSize, int outputChannels) noexcept;
    void reset() noexcept;
    void setState(const State& state) noexcept;
    [[nodiscard]] State getState() const noexcept;
    void setParameters(const Parameters& parameters) noexcept;
    [[nodiscard]] const Parameters& parameters() const noexcept;
    [[nodiscard]] int activeVoiceCount() const noexcept;
    [[nodiscard]] bool isNoteActive(std::uint64_t noteId) const noexcept;

    // Events must be sorted by sampleOffset. Processing uses fixed storage and
    // performs no allocation, locking, logging, or main-thread communication.
    void process(
        float* const* outputs,
        int outputChannels,
        int sampleCount,
        std::span<const NoteEvent> events) noexcept;

    [[nodiscard]] static float midiNoteToFrequency(int midiNote) noexcept;

private:
    enum class EnvelopeStage : std::uint8_t { idle, attack, decay, sustain, release };

    struct FilterState {
        float x1 = 0.0f;
        float x2 = 0.0f;
        float y1 = 0.0f;
        float y2 = 0.0f;
    };

    struct Voice {
        bool active = false;
        std::uint64_t noteId = 0;
        std::uint64_t age = 0;
        int midiNote = 60;
        float velocity = 0.0f;
        double phase = 0.0;
        double phaseIncrement = 0.0;
        float envelope = 0.0f;
        float releaseStart = 0.0f;
        EnvelopeStage envelopeStage = EnvelopeStage::idle;
        FilterState filter {};
    };

    struct FilterCoefficients {
        float b0 = 1.0f;
        float b1 = 0.0f;
        float b2 = 0.0f;
        float a1 = 0.0f;
        float a2 = 0.0f;
    };

    struct EnvelopeCoefficients {
        float attackDelta = 1.0f;
        float decayCoefficient = 1.0f;
        float releaseCoefficient = 1.0f;
    };

    Voice& allocateVoice() noexcept;
    void startVoice(const NoteEvent& event) noexcept;
    void stopVoice(std::uint64_t noteId) noexcept;
    void allNotesOff() noexcept;
    void applyEvent(const NoteEvent& event) noexcept;
    float renderVoice(
        Voice& voice,
        const FilterCoefficients& filter,
        const EnvelopeCoefficients& envelope) noexcept;
    float advanceEnvelope(Voice& voice, const EnvelopeCoefficients& envelope) noexcept;
    float oscillatorSample(Voice& voice) const noexcept;
    static float processFilter(Voice& voice, float input, const FilterCoefficients& filter) noexcept;
    [[nodiscard]] FilterCoefficients filterCoefficients() const noexcept;
    [[nodiscard]] EnvelopeCoefficients envelopeCoefficients() const noexcept;

    std::array<Voice, maximumVoices> voices_ {};
    State state_ {};
    double sampleRate_ = 48000.0;
    int maximumBlockSize_ = 128;
    int preparedOutputChannels_ = 2;
    std::uint64_t ageCounter_ = 0;
};

} // namespace monolite
