FROM php:8.3-apache

RUN docker-php-ext-install pdo_mysql \
  && a2enmod rewrite \
  && printf "date.timezone = Asia/Manila\n" > /usr/local/etc/php/conf.d/timezone.ini

COPY new-folder /var/www/html/new-folder

ENV APACHE_DOCUMENT_ROOT=/var/www/html/new-folder/public
RUN sed -ri 's!/var/www/html!${APACHE_DOCUMENT_ROOT}!g' /etc/apache2/sites-available/*.conf /etc/apache2/apache2.conf /etc/apache2/conf-available/*.conf \
  && printf '#!/bin/sh\nif [ -n "${PORT:-}" ]; then\n  sed -ri "s/Listen [0-9]+/Listen ${PORT}/g" /etc/apache2/ports.conf\n  sed -ri "s/<VirtualHost \\*:[0-9]+>/<VirtualHost *:${PORT}>/g" /etc/apache2/sites-available/*.conf\nfi\nexec apache2-foreground\n' > /usr/local/bin/docker-start.sh \
  && chmod +x /usr/local/bin/docker-start.sh

CMD ["/usr/local/bin/docker-start.sh"]
