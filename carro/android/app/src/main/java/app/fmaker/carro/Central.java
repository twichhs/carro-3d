package app.fmaker.carro;

import android.os.SystemClock;
import java.util.Set;
import java.util.concurrent.CopyOnWriteArraySet;
import org.json.JSONObject;

/** Liga o app aberto no celular à tela do carro. Os dois vivem no mesmo processo. */
final class Central {

    interface Ouvinte {
        void carroMudou(boolean conectado);
    }

    /** Sem fio, a conexão às vezes cai no meio do caminho: voltando até aqui, em ms, a viagem continua sozinha */
    private static final long PRAZO = 10 * 60_000;

    private static final Set<Ouvinte> ouvintes = new CopyOnWriteArraySet<>();
    private static PaginaNoCarro carro;
    private static Runnable gps;
    private static JSONObject viagem;
    private static long cortada;

    private Central() {}

    static void ouvir(Ouvinte o) {
        ouvintes.add(o);
    }

    static void deixarDeOuvir(Ouvinte o) {
        ouvintes.remove(o);
    }

    static boolean conectado() {
        return carro != null;
    }

    static void conectar(PaginaNoCarro pagina, Runnable ligarGps) {
        carro = pagina;
        gps = ligarGps;
        if (viagem != null && SystemClock.elapsedRealtime() - cortada < PRAZO) pagina.irPara(viagem, true);
        viagem = null;
        for (Ouvinte o : ouvintes) o.carroMudou(true);
    }

    static void desconectar(PaginaNoCarro pagina) {
        if (carro != pagina) return; // já há uma conexão mais nova
        viagem = pagina.viagem();
        cortada = SystemClock.elapsedRealtime();
        carro = null;
        gps = null;
        for (Ouvinte o : ouvintes) o.carroMudou(false);
    }

    /** O app abriu no celular, talvez com a localização recém-liberada: tenta de novo na tela do carro */
    static void religarGps() {
        if (carro != null && !carro.temGps()) gps.run();
    }

    static PaginaNoCarro carro() {
        return carro;
    }
}
