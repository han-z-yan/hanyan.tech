// Contact form. It sends the message through Web3Forms, which forwards it to
// my inbox, so no email address has to be printed on the page.
(function () {
  var form = document.getElementById("contact-form");
  if (!form) return;
  var status = document.getElementById("form-status");
  var button = form.querySelector("button[type=submit]");

  function say(text, kind) {
    status.textContent = text;
    status.className = "form-status" + (kind ? " " + kind : "");
  }

  form.addEventListener("submit", function (e) {
    e.preventDefault();
    if (!form.checkValidity()) { form.reportValidity(); return; }

    // The "I am human" check has to be done first. Web3Forms checks it again.
    var check = form.querySelector('[name="h-captcha-response"]');
    if (!check || !check.value) { say("Please tick the \"I am human\" box first.", "err"); return; }

    var data = {};
    Array.prototype.forEach.call(form.elements, function (el) {
      if (!el.name) return;
      if (el.type === "checkbox") { if (el.checked) data[el.name] = "on"; return; }
      data[el.name] = el.value;
    });

    button.disabled = true;
    say("Sending...", "");
    fetch("https://api.web3forms.com/submit", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(data)
    })
      .then(function (r) { return r.json(); })
      .then(function (j) {
        button.disabled = false;
        if (j.success) {
          form.reset();
          if (window.hcaptcha) window.hcaptcha.reset();
          say("Thanks! Your message was sent.", "ok");
        } else {
          say("That did not go through: " + (j.message || "please try again."), "err");
        }
      })
      .catch(function () {
        button.disabled = false;
        say("Network problem. Please try again in a moment.", "err");
      });
  });
})();
