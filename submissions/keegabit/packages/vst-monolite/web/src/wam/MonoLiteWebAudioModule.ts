import { WebAudioModule } from "@webaudiomodules/sdk";
import { monoLiteDescriptor } from "./descriptor";
import { createElement, destroyElement } from "./gui";
import { MonoLiteWamNode } from "./MonoLiteWamNode";
export default class MonoLiteWebAudioModule extends WebAudioModule<MonoLiteWamNode> {
  constructor(groupId: string, context: BaseAudioContext) {
    super(groupId, context);
    Object.assign(this._descriptor, monoLiteDescriptor);
  }
  async createAudioNode(initialState?: unknown): Promise<MonoLiteWamNode> {
    await MonoLiteWamNode.addModules(this.audioContext, this.moduleId);
    const node = new MonoLiteWamNode(this);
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
