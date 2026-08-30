#include "SynthEngine.h"

#include <array>
#include <cstdint>
#include <new>

#ifdef __EMSCRIPTEN__
#include <emscripten/emscripten.h>
#define WEBLER_EXPORT extern "C" EMSCRIPTEN_KEEPALIVE
#else
#define WEBLER_EXPORT extern "C"
#endif

namespace {
struct WeblerWasmHost {
    static constexpr std::size_t maximumEvents = 4096;
    static constexpr std::size_t maximumBlock = 2048;
    webler::SynthEngine engine;
    std::array<webler::NoteEvent, maximumEvents> notes {};
    std::array<webler::ParameterEvent, maximumEvents> parameters {};
    std::array<float, maximumBlock> left {};
    std::array<float, maximumBlock> right {};
    std::size_t noteCount = 0;
    std::size_t parameterCount = 0;
    int channels = 2;
};

WeblerWasmHost* host(std::uintptr_t handle) {
    return reinterpret_cast<WeblerWasmHost*>(handle);
}
} // namespace

WEBLER_EXPORT std::uintptr_t webler_create() {
    return reinterpret_cast<std::uintptr_t>(new (std::nothrow) WeblerWasmHost {});
}
WEBLER_EXPORT void webler_destroy(std::uintptr_t handle) { delete host(handle); }

WEBLER_EXPORT int webler_prepare(std::uintptr_t handle, double sampleRate, int maximumBlock, int channels) {
    auto* instance = host(handle);
    if (!instance || maximumBlock <= 0 || maximumBlock > static_cast<int>(WeblerWasmHost::maximumBlock)) return 0;
    instance->channels = channels <= 1 ? 1 : 2;
    instance->engine.prepare(sampleRate, maximumBlock, instance->channels);
    return 1;
}

WEBLER_EXPORT void webler_reset(std::uintptr_t handle) {
    if (auto* instance = host(handle)) instance->engine.reset();
}

WEBLER_EXPORT void webler_clear_events(std::uintptr_t handle) {
    if (auto* instance = host(handle)) { instance->noteCount = 0; instance->parameterCount = 0; }
}

WEBLER_EXPORT int webler_add_note_event(std::uintptr_t handle, int type, std::uint32_t noteId,
    int midiNote, float velocity, int sampleOffset) {
    auto* instance = host(handle);
    if (!instance || instance->noteCount >= instance->notes.size()) return 0;
    instance->notes[instance->noteCount++] = {
        static_cast<webler::NoteEventType>(type), noteId, midiNote, velocity, sampleOffset };
    return 1;
}

WEBLER_EXPORT int webler_add_parameter_event(std::uintptr_t handle, int parameter, float value,
    int sampleOffset) {
    auto* instance = host(handle);
    if (!instance || instance->parameterCount >= instance->parameters.size() || parameter < 0
        || parameter >= static_cast<int>(webler::kParameterCount)) return 0;
    instance->parameters[instance->parameterCount++] = {
        static_cast<std::uint16_t>(parameter), value, sampleOffset };
    return 1;
}

WEBLER_EXPORT void webler_set_parameter(std::uintptr_t handle, int parameter, float value) {
    if (auto* instance = host(handle)) instance->engine.setParameter(static_cast<std::size_t>(parameter), value);
}

WEBLER_EXPORT void webler_set_portamento(std::uintptr_t handle, float startMidiNote, float seconds) {
    if (auto* instance = host(handle)) instance->engine.setPortamento(startMidiNote, seconds);
}

WEBLER_EXPORT float webler_get_parameter(std::uintptr_t handle, int parameter) {
    if (auto* instance = host(handle)) return instance->engine.getParameter(static_cast<std::size_t>(parameter));
    return 0.0f;
}

WEBLER_EXPORT int webler_process(std::uintptr_t handle, int samples, double bpm,
    double beatPosition, int playing) {
    auto* instance = host(handle);
    if (!instance || samples <= 0 || samples > static_cast<int>(instance->left.size())) return 0;
    float* outputs[] { instance->left.data(), instance->right.data() };
    instance->engine.process(outputs, instance->channels, samples,
        std::span(instance->notes.data(), instance->noteCount),
        std::span(instance->parameters.data(), instance->parameterCount),
        { bpm, beatPosition, playing != 0 });
    instance->noteCount = 0;
    instance->parameterCount = 0;
    return 1;
}

WEBLER_EXPORT float* webler_output(std::uintptr_t handle, int channel) {
    auto* instance = host(handle);
    if (!instance) return nullptr;
    return channel <= 0 ? instance->left.data() : instance->right.data();
}

WEBLER_EXPORT int webler_active_voices(std::uintptr_t handle) {
    if (auto* instance = host(handle)) return instance->engine.activeVoiceCount();
    return 0;
}
