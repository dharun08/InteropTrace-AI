import { HL7Segment, HL7Field, MessageType, ValidationError } from '../types';

const HL7_DICTIONARY: Record<string, Record<number, string>> = {
  MSH: {
    1: 'Field Separator',
    2: 'Encoding Characters',
    3: 'Sending Application',
    4: 'Sending Facility',
    5: 'Receiving Application',
    6: 'Receiving Facility',
    7: 'Date/Time of Message',
    9: 'Message Type',
    10: 'Message Control ID',
    11: 'Processing ID',
    12: 'Version ID',
  },
  PID: {
    1: 'Set ID',
    3: 'Patient ID',
    5: 'Patient Name',
    7: 'Date of Birth',
    8: 'Administrative Sex',
    10: 'Race',
    11: 'Patient Address',
  },
  OBR: {
    1: 'Set ID',
    2: 'Placer Order Number',
    3: 'Filler Order Number',
    4: 'Universal Service ID',
    7: 'Observation Date/Time',
    13: 'Relevant Clinical Info',
  },
  OBX: {
    1: 'Set ID',
    2: 'Value Type',
    3: 'Observation Identifier',
    5: 'Observation Value',
    6: 'Units',
    11: 'Observation Result Status',
  },
  PV1: {
    2: 'Patient Class',
    3: 'Assigned Patient Location',
    7: 'Attending Doctor',
    10: 'Hospital Service',
    19: 'Visit Number',
    44: 'Admit Date/Time',
  },
  EVN: {
    1: 'Event Type Code',
    2: 'Recorded Date/Time',
    4: 'Event Reason Code',
    5: 'Operator ID',
  },
  ORC: {
    1: 'Order Control',
    2: 'Placer Order Number',
    3: 'Filler Order Number',
    5: 'Order Status',
    9: 'Date/Time of Transaction',
  },
};

export function detectMessageType(message: string): MessageType {
  const trimmed = message.trim();
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    try {
      JSON.parse(trimmed);
      return 'FHIR';
    } catch {
      return 'UNKNOWN';
    }
  }
  if (trimmed.startsWith('MSH')) {
    return 'HL7v2';
  }
  return 'UNKNOWN';
}

export function parseHL7v2(message: string): { segments: HL7Segment[]; errors: ValidationError[] } {
  const segments: HL7Segment[] = [];
  const errors: ValidationError[] = [];
  const lines = message.split(/[\r\n]+/).filter(l => l.trim().length > 0);

  lines.forEach((line, lineIdx) => {
    const parts = line.split('|');
    const segmentName = parts[0];
    
    // MSH is special because field 1 is the separator itself
    const fields: HL7Field[] = [];
    
    if (segmentName === 'MSH') {
      // MSH|1 is the separator, MSH|2 is encoding
      fields.push({ index: 1, name: 'Field Separator', value: '|' });
      fields.push({ index: 2, name: 'Encoding Characters', value: parts[1] || '' });
      for (let i = 2; i < parts.length; i++) {
        const fieldIndex = i + 1;
        fields.push({
          index: fieldIndex,
          name: HL7_DICTIONARY[segmentName]?.[fieldIndex] || `Field ${fieldIndex}`,
          value: parts[i] || '',
        });
      }
    } else {
      for (let i = 1; i < parts.length; i++) {
        const fieldIndex = i;
        fields.push({
          index: fieldIndex,
          name: HL7_DICTIONARY[segmentName]?.[fieldIndex] || `Field ${fieldIndex}`,
          value: parts[i] || '',
        });
      }
    }

    segments.push({
      name: segmentName,
      fields,
      raw: line,
    });

    // Basic Validation
    if (segmentName === 'PID') {
      const dobField = fields.find(f => f.index === 7);
      if (dobField && dobField.value && !/^\d{8}$/.test(dobField.value)) {
        errors.push({
          location: `PID-7`,
          message: `Invalid Date of Birth format. Expected YYYYMMDD, received "${dobField.value}"`,
          severity: 'error',
        });
      }
    }
  });

  if (!segments.some(s => s.name === 'MSH')) {
    errors.push({ location: 'Global', message: 'MSH segment is missing', severity: 'error' });
  }
  if (!segments.some(s => s.name === 'PID')) {
    errors.push({ location: 'Global', message: 'PID segment is missing', severity: 'error' });
  }

  return { segments, errors };
}
