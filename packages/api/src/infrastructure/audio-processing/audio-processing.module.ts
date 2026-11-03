import { Global, Module } from '@nestjs/common';
import { appConfig } from 'src/core/config/app-config';
import { AudioProcessor } from './audio-processor.port';
import { FfmpegAudioProcessor } from './ffmpeg.processor';
import { SimulatedAudioProcessor } from './simulated.processor';

@Global()
@Module({
  providers: [
    {
      provide: AudioProcessor,
      useClass:
        appConfig().audio.processor === 'ffmpeg' ? FfmpegAudioProcessor : SimulatedAudioProcessor,
    },
  ],
  exports: [AudioProcessor],
})
export class AudioProcessingModule {}
