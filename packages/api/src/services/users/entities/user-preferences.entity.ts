import { Column, Entity, PrimaryColumn } from 'typeorm';

@Entity('user_preferences')
export class UserPreferences {
  @PrimaryColumn('uuid')
  userId: string;

  @Column({ type: 'boolean', default: true })
  autoplayNext: boolean;

  @Column({ type: 'boolean', default: true })
  resumeAcrossDevices: boolean;

  @Column({ type: 'boolean', default: true })
  downloadOnWifiOnly: boolean;

  /** playback speed ×100 (120 = 1.2×) */
  @Column({ type: 'integer', default: 100 })
  defaultSpeedPercent: number;
}
