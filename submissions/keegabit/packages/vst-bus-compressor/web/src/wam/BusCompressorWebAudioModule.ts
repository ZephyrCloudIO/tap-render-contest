import { WebAudioModule } from "@webaudiomodules/sdk";
import { BusCompressorWamNode } from "./BusCompressorWamNode";
import { busCompressorDescriptor } from "./descriptor";
import { createElement, destroyElement } from "./gui";

export default class BusCompressorWebAudioModule extends WebAudioModule<BusCompressorWamNode> {
  constructor(groupId: string, audioContext: BaseAudioContext) {
    super(groupId, audioContext);
    Object.assign(this._descriptor, busCompressorDescriptor);
  }
  async createAudioNode(initialState?: unknown): Promise<BusCompressorWamNode> {
    await BusCompressorWamNode.addModules(this.audioContext, this.moduleId);
    const node = new BusCompressorWamNode(this);
    await node._initialize();
    if (initialState !== undefined) await node.setState(initialState);
    return node;
  }
  async createGui(): Promise<HTMLElement> {
    return createElement(this);
  }
  destroyGui(element: Element): void {
    destroyElement(element);
  }
}
