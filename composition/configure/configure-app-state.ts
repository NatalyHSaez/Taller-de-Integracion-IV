import { configureAppState } from '../../src/core/application/session/app-state';
import { dataClient } from '../../src/core/infrastructure/http/data';
import { getMePatients } from '../../src/modules/relationships/infrastructure/api/relationships-api';

import { readLastDoctorPatient, saveLastDoctorPatient } from '../../src/core/infrastructure/storage/token-storage';

/** Único punto donde se conectan los adaptadores reales del estado global. */
configureAppState({
  readLastPatient: readLastDoctorPatient,
  saveLastPatient: saveLastDoctorPatient,
  listLinkedPatients: getMePatients,
  clearClinicalCache: () => dataClient.clearCache(),
});
