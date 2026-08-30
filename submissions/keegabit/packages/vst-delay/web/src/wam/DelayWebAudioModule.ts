import { WebAudioModule } from "@webaudiomodules/sdk";
import { DelayWamNode } from "./DelayWamNode";
import { delayDescriptor } from "./descriptor";
import { createElement, destroyElement } from "./gui";

export default class DelayWebAudioModule extends WebAudioModule<DelayWamNode> {
  constructor(groupId: string, audioContext: BaseAudioContext) {
    super(groupId, audioContext);
    Object.assign(this._descriptor, delayDescriptor);
  }

  async createAudioNode(initialState?: unknown): Promise<DelayWamNode> {
    await DelayWamNode.addModules(this.audioContext, this.moduleId);
    const node = new DelayWamNode(this);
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
