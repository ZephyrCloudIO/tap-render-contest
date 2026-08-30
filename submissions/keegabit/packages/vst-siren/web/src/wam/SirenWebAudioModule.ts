import { WebAudioModule } from "@webaudiomodules/sdk";
import { sirenDescriptor } from "./descriptor";
import { createElement, destroyElement } from "./gui";
import { SirenWamNode } from "./SirenWamNode";

export default class SirenWebAudioModule extends WebAudioModule<SirenWamNode> {
  constructor(groupId: string, audioContext: BaseAudioContext) {
    super(groupId, audioContext);
    Object.assign(this._descriptor, sirenDescriptor);
  }

  async createAudioNode(initialState?: unknown): Promise<SirenWamNode> {
    await SirenWamNode.addModules(this.audioContext, this.moduleId);
    const node = new SirenWamNode(this);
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
