package app.fmaker.carro;

import android.os.Bundle;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebSettings;
import android.webkit.WebView;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.WebViewListener;

/** O app no celular */
public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle estado) {
        registerPlugin(PonteDoCelular.class);
        super.onCreate(estado);
        // o tamanho de letra escolhido no celular vale aqui também, até 130%
        WebSettings pagina = getBridge().getWebView().getSettings();
        pagina.setTextZoom(Math.min(pagina.getTextZoom(), 130));
        // se a página cair por falta de memória, abre outra em vez de fechar o app (e a tela do carro junto)
        getBridge().addWebViewListener(new WebViewListener() {
            @Override
            public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail motivo) {
                recreate();
                return true;
            }
        });
    }
}
