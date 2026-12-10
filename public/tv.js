(function () {
  var config = window.APP_CONFIG;
  var url = document.getElementById('join-url');
  if (config && url) {
    url.appendChild(document.createTextNode(config.publicBaseUrl || ''));
  }
}());
