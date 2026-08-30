import { WebAudioModule } from "@webaudiomodules/sdk";
import { simpleSynthDescriptor } from "./descriptor";
import { createElement, destroyElement } from "./gui";
import { SimpleSynthWamNode } from "./SimpleSynthWamNode";
export default class SimpleSynthWebAudioModule extends WebAudioModule<SimpleSynthWamNode> {
  constructor(groupId: string, context: BaseAudioContext) {
    super(groupId, context);
    Object.assign(this._descriptor, simpleSynthDescriptor);
  }
  async createAudioNode(initialState?: unknown): Promise<SimpleSynthWamNode> {
    await SimpleSynthWamNode.addModules(this.audioContext, this.moduleId);
    const node = new SimpleSynthWamNode(this);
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
