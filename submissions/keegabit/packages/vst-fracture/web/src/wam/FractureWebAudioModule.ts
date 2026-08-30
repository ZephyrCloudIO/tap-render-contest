import { WebAudioModule } from "@webaudiomodules/sdk";
import { fractureDescriptor } from "./descriptor";
import { FractureWamNode } from "./FractureWamNode";
import { createElement, destroyElement } from "./gui";

export default class FractureWebAudioModule extends WebAudioModule<FractureWamNode> {
  constructor(groupId: string, audioContext: BaseAudioContext) {
    super(groupId, audioContext);
    Object.assign(this._descriptor, fractureDescriptor);
  }

  async createAudioNode(initialState?: unknown): Promise<FractureWamNode> {
    await FractureWamNode.addModules(this.audioContext, this.moduleId);
    const node = new FractureWamNode(this);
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
