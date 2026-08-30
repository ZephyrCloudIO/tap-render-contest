#include "ParameterSchema.h"

#include <set>

int main()
{
    std::set<std::string_view> identifiers;
    for (const auto& parameter : siren::parameterDefinitions)
    {
        if (parameter.stableId.empty() || parameter.minimum >= parameter.maximum)
            return 1;
        if (parameter.defaultValue < parameter.minimum || parameter.defaultValue > parameter.maximum)
            return 1;
        if (!identifiers.insert(parameter.stableId).second)
            return 1;
        if (siren::findParameter(parameter.stableId) != &parameter)
            return 1;
    }

    if (siren::stateVersion != 9 || siren::findParameter("missing") != nullptr)
        return 1;
    if (siren::findParameter("sub_waveform") == nullptr || siren::findParameter("noise_type") == nullptr
        || siren::findParameter("filter_type") == nullptr)
        return 1;
}
