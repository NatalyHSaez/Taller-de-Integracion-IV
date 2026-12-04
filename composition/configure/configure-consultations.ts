import { configureConsultations } from '../../src/modules/consultations/application/ports/consultations-port';
import * as consultationsApi from '../../src/modules/consultations/infrastructure/api/consultations-api';

configureConsultations(consultationsApi);
