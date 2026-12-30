package app.fmaker.carro;

import android.Manifest;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.SystemClock;
import android.provider.Settings;
import android.view.WindowManager;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

/** O que a página do celular pede ao Android. O outro lado está em src/nativo.ts. */
@CapacitorPlugin(
    name = "Carro",
    permissions = {
        @Permission(alias = "gps", strings = { Manifest.permission.ACCESS_COARSE_LOCATION, Manifest.permission.ACCESS_FINE_LOCATION }),
        @Permission(alias = "sempre", strings = { Manifest.permission.ACCESS_BACKGROUND_LOCATION }),
    }
)
public class PonteDoCelular extends Plugin implements Central.Ouvinte {

    private static final String ANDROID_AUTO = "com.google.android.projection.gearhead";

    @Override
    public void load() {
        Central.ouvir(this);
    }

    @Override
    protected void handleOnDestroy() {
        Central.deixarDeOuvir(this);
    }

    @Override
    public void carroMudou(boolean conectado) {
        notifyListeners("mudou", situacao());
    }

    @Override
    protected void handleOnResume() {
        Central.religarGps();
        notifyListeners("mudou", situacao()); // a pessoa pode ter mexido nos ajustes do Android
    }

    private JSObject situacao() {
        JSObject s = new JSObject();
        s.put("conectado", Central.conectado());
        s.put("gps", Localizacao.sempre(getContext()) ? "sempre" : Localizacao.permitida(getContext()) ? "usando" : "nao");
        s.put("origem", Origem.certa(getContext()));
        s.put("instalado", Origem.quando(getContext()));
        s.put("androidAuto", temAndroidAuto());
        return s;
    }

    private boolean temAndroidAuto() {
        try {
            getContext().getPackageManager().getPackageInfo(ANDROID_AUTO, 0);
            return true;
        } catch (PackageManager.NameNotFoundException naoTem) {
            return false;
        }
    }

    @PluginMethod
    public void situacao(PluginCall pedido) {
        pedido.resolve(situacao());
    }

    /** Manda o destino escolhido no celular para a tela do carro */
    @PluginMethod
    public void mandar(PluginCall pedido) {
        getActivity().runOnUiThread(() -> {
            PaginaNoCarro carro = Central.carro();
            if (carro == null) {
                pedido.reject("O carro não está conectado");
                return;
            }
            carro.irPara(pedido.getObject("destino"), pedido.getBoolean("partir", false));
            pedido.resolve();
        });
    }

    private long pediu;

    /** O Android pede em duas vezes: primeiro "durante o uso", depois "o tempo todo", na tela de ajustes dele */
    @PluginMethod
    public void liberarGps(PluginCall pedido) {
        if (Localizacao.permitida(getContext())) depoisDoGps(pedido);
        else pedir("gps", pedido, "depoisDoGps");
    }

    private void pedir(String qual, PluginCall pedido, String depois) {
        pediu = SystemClock.elapsedRealtime();
        requestPermissionForAlias(qual, pedido, depois);
    }

    /** Depois de duas recusas o Android para de perguntar e responde na hora: aí só dá para liberar nos ajustes */
    private void semPergunta() {
        if (SystemClock.elapsedRealtime() - pediu < 800) abrirAjustes(getContext().getPackageName());
    }

    @PermissionCallback
    private void depoisDoGps(PluginCall pedido) {
        Central.religarGps();
        if (!Localizacao.permitida(getContext())) {
            semPergunta();
            pedido.resolve(situacao());
        } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q && !Localizacao.sempre(getContext())) {
            pedir("sempre", pedido, "depoisDoSempre");
        } else {
            pedido.resolve(situacao());
        }
    }

    @PermissionCallback
    private void depoisDoSempre(PluginCall pedido) {
        if (!Localizacao.sempre(getContext())) semPergunta();
        pedido.resolve(situacao());
    }

    @PluginMethod
    public void corrigirOrigem(PluginCall pedido) {
        try {
            Origem.corrigir(getActivity());
            pedido.resolve();
        } catch (RuntimeException falhou) {
            pedido.reject("O instalador do Android não abriu", falhou);
        }
    }

    @PluginMethod
    public void abrirAndroidAuto(PluginCall pedido) {
        try {
            getActivity().startActivity(new Intent(Intent.ACTION_APPLICATION_PREFERENCES).setPackage(ANDROID_AUTO));
        } catch (ActivityNotFoundException | SecurityException naoAbre) {
            abrirAjustes(ANDROID_AUTO); // de lá, "Configurações adicionais no app"
        }
        pedido.resolve();
    }

    private void abrirAjustes(String app) {
        getActivity().startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", app, null)));
    }

    /** Guiando no celular, a tela não apaga */
    @PluginMethod
    public void telaAcesa(PluginCall pedido) {
        boolean sim = pedido.getBoolean("sim", false);
        getActivity().runOnUiThread(() -> {
            if (sim) getActivity().getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            else getActivity().getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        });
        pedido.resolve();
    }
}
