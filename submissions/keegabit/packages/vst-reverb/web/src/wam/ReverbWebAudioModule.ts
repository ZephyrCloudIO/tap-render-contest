import { WebAudioModule } from "@webaudiomodules/sdk";
import { createElement, destroyElement } from "./gui";
import { reverbDescriptor } from "./descriptor";
import { ReverbWamNode } from "./ReverbWamNode";

export default class ReverbWebAudioModule extends WebAudioModule<ReverbWamNode> {
  constructor(groupId: string, audioContext: BaseAudioContext) {
    super(groupId, audioContext);
    Object.assign(this._descriptor, reverbDescriptor);
  }

  async createAudioNode(initialState?: unknown): Promise<ReverbWamNode> {
    await ReverbWamNode.addModules(this.audioContext, this.moduleId);
    const node = new ReverbWamNode(this);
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
