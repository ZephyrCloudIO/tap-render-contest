import { WebAudioModule } from "@webaudiomodules/sdk";
import { createElement, destroyElement } from "./gui";
import { tapeMachineDescriptor } from "./descriptor";
import { TapeMachineWamNode } from "./TapeMachineWamNode";
export default class TapeMachineWebAudioModule extends WebAudioModule<TapeMachineWamNode> {
  constructor(groupId: string, audioContext: BaseAudioContext) {
    super(groupId, audioContext);
    Object.assign(this._descriptor, tapeMachineDescriptor);
  }
  async createAudioNode(initialState?: unknown): Promise<TapeMachineWamNode> {
    await TapeMachineWamNode.addModules(this.audioContext, this.moduleId);
    const node = new TapeMachineWamNode(this);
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
