package app.fmaker.carro;

import android.content.Context;
import android.media.AudioAttributes;
import android.media.AudioFocusRequest;
import android.media.AudioFormat;
import android.media.AudioManager;
import android.media.AudioTrack;
import android.os.Handler;
import android.os.Looper;
import org.json.JSONArray;
import org.json.JSONException;

/** Toca os avisos de radar como som de navegação: o carro abaixa a música por um instante. As notas vêm de src/som.ts. */
final class Som {

    private static final int TAXA = 44100;
    /** O carro leva um tempinho para abrir o canal de navegação e come o começo do som */
    private static final double SILENCIO = 0.25;
    private static final AudioAttributes TIPO = new AudioAttributes.Builder()
        .setUsage(AudioAttributes.USAGE_ASSISTANCE_NAVIGATION_GUIDANCE)
        .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
        .build();

    private Som() {}

    /** Cada nota é [quando começa, tom, duração, força] */
    static void tocar(Context contexto, JSONArray notas) throws JSONException {
        short[] onda = desenhar(notas);
        AudioTrack caixa = new AudioTrack.Builder()
            .setAudioAttributes(TIPO)
            .setAudioFormat(new AudioFormat.Builder().setEncoding(AudioFormat.ENCODING_PCM_16BIT).setSampleRate(TAXA).setChannelMask(AudioFormat.CHANNEL_OUT_MONO).build())
            .setTransferMode(AudioTrack.MODE_STATIC)
            .setBufferSizeInBytes(onda.length * 2)
            .build();
        caixa.write(onda, 0, onda.length);

        AudioManager som = contexto.getSystemService(AudioManager.class);
        AudioFocusRequest vez = new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK).setAudioAttributes(TIPO).build();
        som.requestAudioFocus(vez);
        caixa.play();
        new Handler(Looper.getMainLooper()).postDelayed(
            () -> {
                caixa.release();
                som.abandonAudioFocusRequest(vez);
            },
            onda.length * 1000L / TAXA + 150
        );
    }

    private static short[] desenhar(JSONArray notas) throws JSONException {
        double fim = 0;
        for (int i = 0; i < notas.length(); i++) fim = Math.max(fim, notas.getJSONArray(i).getDouble(0) + notas.getJSONArray(i).getDouble(2));
        double[] soma = new double[(int) ((SILENCIO + fim) * TAXA)];
        for (int i = 0; i < notas.length(); i++) {
            JSONArray n = notas.getJSONArray(i);
            double tom = n.getDouble(1), dura = n.getDouble(2), forca = n.getDouble(3) * 2;
            int de = (int) ((SILENCIO + n.getDouble(0)) * TAXA);
            for (int k = 0; k < dura * TAXA && de + k < soma.length; k++) {
                double t = (double) k / TAXA;
                // entra e sai macio, para não estalar
                double volume = t < 0.012 ? (forca * t) / 0.012 : forca * Math.pow(0.0001 / forca, (t - 0.012) / (dura - 0.012));
                soma[de + k] += volume * Math.sin(2 * Math.PI * tom * t);
            }
        }
        short[] onda = new short[soma.length];
        for (int i = 0; i < soma.length; i++) onda[i] = (short) (Math.max(-1, Math.min(1, soma[i])) * Short.MAX_VALUE);
        return onda;
    }
}
