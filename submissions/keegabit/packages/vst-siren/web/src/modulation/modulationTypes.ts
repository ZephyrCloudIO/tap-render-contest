export type ModulationPolarity = "bipolar" | "unipolar";

export interface SirenModulationRoute {
  id: string;
  sourceId: string;
  destinationId: string;
  bypassed: boolean;
  amount: number;
  sourceCurve: number;
  polarity: ModulationPolarity;
  auxiliarySourceId: string;
  auxiliaryAmount: number;
  outputCurve: number;
}

export interface SirenLfoShapePoint {
  x: number;
  y: number;
  curve: number;
}

export type SirenLfoShapes = readonly (readonly SirenLfoShapePoint[])[];
