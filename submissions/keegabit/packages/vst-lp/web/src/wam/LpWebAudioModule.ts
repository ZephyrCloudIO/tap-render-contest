import { WebAudioModule } from "@webaudiomodules/sdk";
import { lpDescriptor } from "./descriptor";
import { LpWamNode } from "./LpWamNode";
import { createElement, destroyElement } from "./gui";

export default class LpWebAudioModule extends WebAudioModule<LpWamNode> {
  constructor(groupId: string, audioContext: BaseAudioContext) {
    super(groupId, audioContext);
    Object.assign(this._descriptor, lpDescriptor);
  }

  async createAudioNode(initialState?: unknown): Promise<LpWamNode> {
    await LpWamNode.addModules(this.audioContext, this.moduleId);
    const node = new LpWamNode(this);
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
