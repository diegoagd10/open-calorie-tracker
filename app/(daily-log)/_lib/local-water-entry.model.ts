import type { WaterEntry } from './api/models'
import type { LocalMoment } from './moment.model'

export type LocalWaterEntry = Omit<WaterEntry, 'loggedAt'> & LocalMoment
