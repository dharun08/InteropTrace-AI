export type MessageType = 'HL7v2' | 'FHIR' | 'UNKNOWN';

export interface HL7Field {
  index: number;
  name: string;
  value: string;
  description?: string;
}

export interface HL7Segment {
  name: string;
  fields: HL7Field[];
  raw: string;
}

export interface ValidationError {
  location: string;
  message: string;
  severity: 'error' | 'warning';
  explanation?: string;
}

export interface ParsedMessage {
  type: MessageType;
  segments: HL7Segment[];
  fhirData?: any;
  errors: ValidationError[];
  clinicalStory?: string;
}

export interface UsageInfo {
  count: number;
  limit: number;
  remaining: number;
  allowed: boolean;
}

export interface PatientInfo {
  id?: string;
  name?: string;
  dob?: string;
  gender?: string;
}

export interface ClinicalEvent {
  type: string;
  value: string;
  timestamp?: string;
}
