import getRingBuffer from "@webaudiomodules/sdk/src/RingBuffer.js";
import getWamArrayRingBuffer from "@webaudiomodules/sdk/src/WamArrayRingBuffer.js";
import getWamEventRingBuffer from "@webaudiomodules/sdk/src/WamEventRingBuffer.js";
import initializeWamEnv from "@webaudiomodules/sdk/src/WamEnv.js";
import initializeWamGroup from "@webaudiomodules/sdk/src/WamGroup.js";
import getWamParameter from "@webaudiomodules/sdk/src/WamParameter.js";
import getWamParameterInfo from "@webaudiomodules/sdk/src/WamParameterInfo.js";
import getWamParameterInterpolator from "@webaudiomodules/sdk/src/WamParameterInterpolator.js";
import getWamProcessor from "@webaudiomodules/sdk/src/WamProcessor.js";
import { getRenderPlaylistPlayerProcessor, RENDER_PLAYLIST_PROCESSOR_NAME } from "@tap-daw/sampler/render-playlist";
import { getRenderSamplePlayerProcessor, RENDER_SAMPLE_PROCESSOR_NAME } from "@tap-daw/sampler/render-thread";
import getBusCompressorProcessor from "../../packages/vst-bus-compressor/web/src/wam/getBusCompressorProcessor";
import getDelayProcessor from "../../packages/vst-delay/web/src/wam/getDelayProcessor";
import getFractureProcessor from "../../packages/vst-fracture/web/src/wam/getFractureProcessor";
import getLpProcessor from "../../packages/vst-lp/web/src/wam/getLpProcessor";
import { MONOLITE_WAM_PARAMETERS } from "../../packages/vst-monolite/web/src/parameters";
import getMonoLiteProcessor from "../../packages/vst-monolite/web/src/wam/getMonoLiteProcessor";
import { REVERB_PARAMETER_SPECS } from "../../packages/vst-reverb/web/src/parameters";
import getReverbProcessor from "../../packages/vst-reverb/web/src/wam/getReverbProcessor";
import { SIMPLE_SYNTH_WAM_PARAMETERS } from "../../packages/vst-simple-synth/web/src/parameters";
import getSimpleSynthProcessor from "../../packages/vst-simple-synth/web/src/wam/getSimpleSynthProcessor";
import { SIREN_WAM_PARAMETERS } from "../../packages/vst-siren/web/src/parameters";
import getSirenProcessor from "../../packages/vst-siren/web/src/wam/getSirenProcessor";
import getTapeMachineProcessor from "../../packages/vst-tape-machine/web/src/wam/getTapeMachineProcessor";
import { getWamRenderSequencerProcessor } from "../wamRenderSequencer";

const GROUP_ID = "gridline-static-wam-host";
const GROUP_KEY = "gridline-static-wam-host-key";
const SEQUENCER_PROCESSOR_NAME = "gridline-render-midi-sequencer";
const WAM_API_VERSION = "2.0.0-alpha.6";

const moduleIds = [
  "audio.gridline.bus-compressor",
  "audio.gridline.delay",
  "audio.gridline.fracture",
  "audio.gridline.lp",
  "audio.gridline.monolite",
  "audio.gridline.reverb",
  "audio.gridline.simple-synth",
  "audio.gridline.siren",
  "audio.gridline.tape-machine",
] as const;

initializeWamEnv(WAM_API_VERSION);
initializeWamGroup(GROUP_ID, GROUP_KEY);

for (const moduleId of moduleIds) {
  getRingBuffer(moduleId);
  getWamEventRingBuffer(moduleId);
  getWamArrayRingBuffer(moduleId);
  getWamParameter(moduleId);
  getWamParameterInfo(moduleId);
  getWamParameterInterpolator(moduleId);
  getWamProcessor(moduleId);
}

getBusCompressorProcessor("audio.gridline.bus-compressor");
getDelayProcessor("audio.gridline.delay");
getFractureProcessor("audio.gridline.fracture");
getLpProcessor("audio.gridline.lp");
getMonoLiteProcessor("audio.gridline.monolite", MONOLITE_WAM_PARAMETERS);
getReverbProcessor("audio.gridline.reverb", REVERB_PARAMETER_SPECS);
getSimpleSynthProcessor("audio.gridline.simple-synth", SIMPLE_SYNTH_WAM_PARAMETERS);
getSirenProcessor("audio.gridline.siren", SIREN_WAM_PARAMETERS);
getTapeMachineProcessor("audio.gridline.tape-machine");

getWamRenderSequencerProcessor(SEQUENCER_PROCESSOR_NAME, GROUP_ID, GROUP_KEY);
getRenderSamplePlayerProcessor(RENDER_SAMPLE_PROCESSOR_NAME);
getRenderPlaylistPlayerProcessor(RENDER_PLAYLIST_PROCESSOR_NAME);
