#include "PluginEditor.h"

#include <cmath>

namespace {
const auto background = juce::Colour::fromRGB(20, 24, 25);
const auto panel = juce::Colour::fromRGB(27, 31, 32);
const auto text = juce::Colour::fromRGB(216, 221, 221);
const auto muted = juce::Colour::fromRGB(126, 138, 140);
const auto teal = juce::Colour::fromRGB(59, 162, 197);
const auto copper = juce::Colour::fromRGB(185, 77, 69);
const auto amber = juce::Colour::fromRGB(235, 180, 50);
} // namespace

WeblerLookAndFeel::WeblerLookAndFeel() {
    setColour(juce::Slider::textBoxTextColourId, text);
    setColour(juce::Slider::textBoxBackgroundColourId, juce::Colours::transparentBlack);
    setColour(juce::Slider::textBoxOutlineColourId, juce::Colours::transparentBlack);
    setColour(juce::ComboBox::backgroundColourId, panel.brighter(0.18f));
    setColour(juce::ComboBox::textColourId, text);
    setColour(juce::ComboBox::outlineColourId, teal.withAlpha(0.55f));
    setColour(juce::PopupMenu::backgroundColourId, panel);
    setColour(juce::PopupMenu::textColourId, text);
}
void WeblerLookAndFeel::drawRotarySlider(juce::Graphics& graphics, int x, int y, int width,
    int height, float position, float start, float end, juce::Slider&) {
    const auto radius = static_cast<float>(juce::jmin(width, height)) * 0.27f;
    const auto centre = juce::Point<float>(static_cast<float>(x + width) * 0.5f, static_cast<float>(y + height) * 0.43f);
    const auto bounds = juce::Rectangle<float>(centre.x - radius, centre.y - radius, radius * 2.0f, radius * 2.0f);
    graphics.setColour(juce::Colour::fromRGB(8, 12, 15));
    graphics.fillEllipse(bounds);
    graphics.setColour(juce::Colour::fromRGB(53, 66, 69));
    graphics.drawEllipse(bounds, 2.0f);
    juce::Path track;
    track.addCentredArc(centre.x, centre.y, radius + 3.0f, radius + 3.0f, 0.0f, start, end, true);
    graphics.setColour(juce::Colour::fromRGB(45, 59, 62));
    graphics.strokePath(track, juce::PathStrokeType(3.0f));
    juce::Path active;
    active.addCentredArc(centre.x, centre.y, radius + 3.0f, radius + 3.0f, 0.0f, start,
        start + position * (end - start), true);
    graphics.setColour(teal);
    graphics.strokePath(active, juce::PathStrokeType(3.0f));
    const auto angle = start + position * (end - start);
    const auto pointer = juce::Point<float>(centre.x + std::sin(angle) * radius * 0.72f,
        centre.y - std::cos(angle) * radius * 0.72f);
    graphics.setColour(amber);
    graphics.drawLine({ centre, pointer }, 2.5f);
}

void WeblerLookAndFeel::drawToggleButton(juce::Graphics& graphics, juce::ToggleButton& button,
    bool highlighted, bool down) {
    auto bounds = button.getLocalBounds().toFloat().reduced(3.0f);
    const auto active = button.getToggleState();
    graphics.setColour(active ? amber.withAlpha(down ? 0.75f : 0.98f)
                              : panel.brighter(highlighted ? 0.25f : 0.12f));
    graphics.fillRoundedRectangle(bounds, 5.0f);
    graphics.setColour(active ? background : muted);
    graphics.setFont(juce::FontOptions(12.0f, juce::Font::bold));
    graphics.drawText(button.getButtonText(), bounds, juce::Justification::centred);
}

WeblerParameterControl::WeblerParameterControl(
    juce::AudioProcessorValueTreeState& state,
    const webler::ParameterDefinition& definition) {
    const auto id = juce::String(definition.id.data(), definition.id.size());
    label_.setText(juce::String(definition.name.data(), definition.name.size()), juce::dontSendNotification);
    label_.setColour(juce::Label::textColourId, muted);
    label_.setJustificationType(juce::Justification::centred);
    label_.setFont(juce::FontOptions(11.0f, juce::Font::bold));
    addAndMakeVisible(label_);
    setTitle(id);
    setComponentID(id);
    setDescription("Webler parameter " + id);

    if (definition.type == "boolean" || definition.type == "trigger") {
        toggle_ = std::make_unique<juce::ToggleButton>(juce::String(definition.name.data(), definition.name.size()));
        toggle_->setClickingTogglesState(true);
        toggle_->setWantsKeyboardFocus(true);
        addAndMakeVisible(*toggle_);
        buttonAttachment_ = std::make_unique<juce::AudioProcessorValueTreeState::ButtonAttachment>(state, id, *toggle_);
        label_.setVisible(false);
    } else if (definition.type == "enum") {
        choice_ = std::make_unique<juce::ComboBox>();
        const auto values = juce::StringArray::fromTokens(
            juce::String(definition.enumValues.data(), definition.enumValues.size()), "|", "");
        for (int index = 0; index < values.size(); ++index) choice_->addItem(values[index], index + 1);
        choice_->setWantsKeyboardFocus(true);
        addAndMakeVisible(*choice_);
        comboAttachment_ = std::make_unique<juce::AudioProcessorValueTreeState::ComboBoxAttachment>(state, id, *choice_);
    } else {
        slider_ = std::make_unique<juce::Slider>(juce::Slider::LinearVertical,
            juce::Slider::TextBoxBelow);
        slider_->setWantsKeyboardFocus(true);
        slider_->setDoubleClickReturnValue(true, definition.defaultValue);
        slider_->setTextValueSuffix(definition.unit.empty() ? "" : " " + juce::String(definition.unit.data(), definition.unit.size()));
        slider_->setNumDecimalPlacesToDisplay(definition.step < 0.01f ? 3 : definition.step < 1.0f ? 2 : 0);
        addAndMakeVisible(*slider_);
        sliderAttachment_ = std::make_unique<juce::AudioProcessorValueTreeState::SliderAttachment>(state, id, *slider_);
    }
}

void WeblerParameterControl::resized() {
    auto bounds = getLocalBounds();
    label_.setBounds(bounds.removeFromTop(14));
    if (slider_) slider_->setBounds(bounds);
    if (toggle_) toggle_->setBounds(getLocalBounds().reduced(3));
    if (choice_) choice_->setBounds(bounds.reduced(3, 8));
}

WeblerSection::WeblerSection(juce::String title, juce::Colour accent)
    : title_(std::move(title)), accent_(accent) {}

void WeblerSection::addControl(std::unique_ptr<WeblerParameterControl> control) {
    addAndMakeVisible(*control);
    controls_.push_back(std::move(control));
}

void WeblerSection::paint(juce::Graphics& graphics) {
    auto bounds = getLocalBounds().toFloat().reduced(2.0f);
    graphics.setColour(panel);
    graphics.fillRect(bounds);
    graphics.setColour(accent_);
    graphics.fillRect(bounds.removeFromBottom(3.0f));
    graphics.setColour(text);
    graphics.setFont(juce::FontOptions(10.0f, juce::Font::bold));
    graphics.drawText(title_.toUpperCase(), 4, 5, getWidth() - 8, 15, juce::Justification::centred);
}

void WeblerSection::resized() {
    auto bounds = getLocalBounds().reduced(3);
    bounds.removeFromTop(22);
    const auto columns = std::max(1, static_cast<int>(controls_.size()));
    const auto width = bounds.getWidth() / columns;
    for (std::size_t index = 0; index < controls_.size(); ++index) {
        controls_[index]->setBounds(bounds.getX() + static_cast<int>(index) * width, bounds.getY(), width, bounds.getHeight());
    }
}

WeblerAudioProcessorEditor::WeblerAudioProcessorEditor(WeblerAudioProcessor& processor)
    : AudioProcessorEditor(&processor), processor_(processor) {
    setLookAndFeel(&lookAndFeel_);
    setResizable(false, false);
    setSize(1280, 252);

    title_.setText("WEBLER", juce::dontSendNotification);
    title_.setColour(juce::Label::textColourId, text);
    title_.setFont(juce::FontOptions(24.0f, juce::Font::bold));
    addAndMakeVisible(title_);
    subtitle_.setText("POLYPHONIC SIGNAL LAB", juce::dontSendNotification);
    subtitle_.setColour(juce::Label::textColourId, muted);
    subtitle_.setFont(juce::FontOptions(11.0f));
    addAndMakeVisible(subtitle_);
    for (int index = 0; index < processor_.getNumPrograms(); ++index)
        presets_.addItem(processor_.getProgramName(index), index + 1);
    presets_.setSelectedItemIndex(processor_.getCurrentProgram(), juce::dontSendNotification);
    presets_.onChange = [this] { processor_.applyPreset(presets_.getSelectedItemIndex()); };
    presets_.setTitle("Factory preset");
    addAndMakeVisible(presets_);
    panic_.setColour(juce::TextButton::buttonColourId, copper.darker(0.2f));
    panic_.setComponentID("master.panic");
    panic_.onClick = [this] {
        if (auto* parameter = processor_.parameters.getParameter("master.panic")) {
            parameter->setValueNotifyingHost(1.0f);
            juce::Timer::callAfterDelay(80, [safe = juce::Component::SafePointer<WeblerAudioProcessorEditor>(this)] {
                if (safe != nullptr)
                    if (auto* parameter = safe->processor_.parameters.getParameter("master.panic"))
                        parameter->setValueNotifyingHost(0.0f);
            });
        }
    };
    addAndMakeVisible(panic_);

    const std::array groups { "Master", "Arpeggiator", "LFO", "DCO", "HPF", "VCF", "VCA", "Envelope", "Chorus" };
    const std::array accents { teal, teal, copper, copper, teal, copper, copper, copper, teal };
    for (std::size_t group = 0; group < groups.size(); ++group) {
        auto section = std::make_unique<WeblerSection>(groups[group], accents[group]);
        for (const auto& definition : webler::kParameterDefinitions) {
            if (definition.group != groups[group] || definition.id == "master.panic") continue;
            section->addControl(std::make_unique<WeblerParameterControl>(processor_.parameters, definition));
        }
        addAndMakeVisible(*section);
        sections_.push_back(std::move(section));
    }
}

WeblerAudioProcessorEditor::~WeblerAudioProcessorEditor() { setLookAndFeel(nullptr); }

void WeblerAudioProcessorEditor::paint(juce::Graphics& graphics) {
    graphics.fillAll(background);
    juce::ColourGradient glow(teal.withAlpha(0.10f), 0.0f, 0.0f,
        juce::Colours::transparentBlack, static_cast<float>(getWidth()), static_cast<float>(getHeight()), false);
    graphics.setGradientFill(glow);
    graphics.fillAll();
    graphics.setColour(copper.withAlpha(0.55f));
    graphics.drawLine(16.0f, 64.0f, static_cast<float>(getWidth() - 16), 64.0f, 1.0f);
}

void WeblerAudioProcessorEditor::resized() {
    auto bounds = getLocalBounds().reduced(4);
    auto header = bounds.removeFromTop(48);
    title_.setBounds(header.removeFromRight(155));
    subtitle_.setBounds(header.removeFromRight(180));
    panic_.setBounds(header.removeFromLeft(62).reduced(3, 10));
    presets_.setBounds(header.removeFromLeft(190).reduced(3, 10));
    bounds.removeFromTop(3);
    const std::array widths { 175, 175, 175, 260, 45, 170, 50, 120, 102 };
    auto x = bounds.getX();
    for (std::size_t index = 0; index < sections_.size(); ++index) {
        const auto width = index + 1 == sections_.size() ? bounds.getRight() - x : widths[index];
        sections_[index]->setBounds(x, bounds.getY(), width, bounds.getHeight());
        x += width;
    }
}
