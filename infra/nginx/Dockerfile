FROM nginx:1.27-alpine
COPY infra/nginx/nginx.conf /etc/nginx/conf.d/default.conf
COPY . /usr/share/nginx/html
RUN rm -rf /usr/share/nginx/html/infra \
    /usr/share/nginx/html/ANOTAÇÕES \
    /usr/share/nginx/html/LÓGICAS \
    "/usr/share/nginx/html/SERVERS IMPRESSÃO" \
    /usr/share/nginx/html/.git
EXPOSE 80
